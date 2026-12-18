// @ts-expect-error -- three@0.187.0 ships no TypeScript declarations.
import * as THREE from 'three';
// @ts-expect-error -- three addons ship no TypeScript declarations.
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
// @ts-expect-error -- three addons ship no TypeScript declarations.
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
// @ts-expect-error -- three addons ship no TypeScript declarations.
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
// @ts-expect-error -- three addons ship no TypeScript declarations.
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Cold Universe — an entirely procedural, real-time WebGL scene.
 *
 * The terrain lives in 3D object space (no UV lookup, no seam), the sphere is
 * displaced by the CPU once, and the fragment shader adds ice, rock, strata,
 * snow, fracture lines and bump detail procedurally.  Three.js is loaded only
 * from the dynamic import in LoginForm, so the login form stays interactive
 * before this module arrives.
 */

export interface ColdUniverseOptions {
  reducedMotion?: boolean;
  obstacle?: HTMLElement | null;
  onReady?: () => void;
  onUnavailable?: () => void;
}

export interface ColdUniverseHandle {
  setFocus(focused: boolean): void;
  enterSuccess(): void;
  refreshLayout(): void;
  dispose(): void;
}

export function dispose(handle: ColdUniverseHandle | null | undefined): void {
  handle?.dispose();
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const TILT_RAD = 15 * DEG;
const SPIN_PERIOD_SEC = 280;
const CAMERA_FOV = 30;
const SUCCESS_MS = 900;
const LIGHT_DIR_WORLD = new THREE.Vector3(-0.82, 0.4, 0.2).normalize();
const CLEAR_COLOR = 0x020409;

type Vec3 = {x: number; y: number; z: number};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dirFromLonLat(lon: number, lat: number): Vec3 {
  const c = Math.cos(lat);
  return {x: c * Math.sin(lon), y: Math.sin(lat), z: c * Math.cos(lon)};
}

// ---------------------------------------------------------------------------
// 3D simplex noise — coordinates live on the unit sphere, so no UV seam exists.
// ---------------------------------------------------------------------------

const F3 = 1 / 3;
const G3 = 1 / 6;
const GRAD3 = new Float32Array([
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
  1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
  0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1,
]);

class Simplex3D {
  private readonly perm = new Uint8Array(512);

  constructor(seed: number) {
    const source = new Uint8Array(256);
    for (let i = 0; i < 256; i += 1) source[i] = i;
    const random = mulberry32(seed);
    for (let i = 255; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const tmp = source[i];
      source[i] = source[j];
      source[j] = tmp;
    }
    for (let i = 0; i < 512; i += 1) this.perm[i] = source[i & 255];
  }

  private dotGrad(gi: number, x: number, y: number, z: number): number {
    const g = gi * 3;
    return GRAD3[g] * x + GRAD3[g + 1] * y + GRAD3[g + 2] * z;
  }

  noise(xin: number, yin: number, zin: number): number {
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const z0 = zin - (k - t);

    let i1: number;
    let j1: number;
    let k1: number;
    let i2: number;
    let j2: number;
    let k2: number;

    if (x0 >= y0) {
      if (y0 >= z0) {
        i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
      } else if (x0 >= z0) {
        i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1;
      } else {
        i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1;
      }
    } else if (y0 < z0) {
      i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1;
    } else if (x0 < z0) {
      i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1;
    } else {
      i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
    }

    const x1 = x0 - i1 + G3;
    const y1 = y0 - j1 + G3;
    const z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3;
    const y2 = y0 - j2 + 2 * G3;
    const z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3;
    const y3 = y0 - 1 + 3 * G3;
    const z3 = z0 - 1 + 3 * G3;

    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    const p = this.perm;
    const gi0 = p[ii + p[jj + p[kk]]] % 12;
    const gi1 = p[ii + i1 + p[jj + j1 + p[kk + k1]]] % 12;
    const gi2 = p[ii + i2 + p[jj + j2 + p[kk + k2]]] % 12;
    const gi3 = p[ii + 1 + p[jj + 1 + p[kk + 1]]] % 12;

    let n0 = 0;
    let n1 = 0;
    let n2 = 0;
    let n3 = 0;
    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t0 > 0) {
      t0 *= t0;
      n0 = t0 * t0 * this.dotGrad(gi0, x0, y0, z0);
    }
    if (t1 > 0) {
      t1 *= t1;
      n1 = t1 * t1 * this.dotGrad(gi1, x1, y1, z1);
    }
    if (t2 > 0) {
      t2 *= t2;
      n2 = t2 * t2 * this.dotGrad(gi2, x2, y2, z2);
    }
    if (t3 > 0) {
      t3 *= t3;
      n3 = t3 * t3 * this.dotGrad(gi3, x3, y3, z3);
    }
    return 32 * (n0 + n1 + n2 + n3);
  }

  fbm(x: number, y: number, z: number, octaves = 3): number {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let o = 0; o < octaves; o += 1) {
      sum += amp * this.noise(x, y, z);
      norm += amp;
      x = x * 2.02 + 13.7;
      y = y * 2.02 - 7.3;
      z = z * 2.02 + 4.1;
      amp *= 0.5;
    }
    return sum / norm;
  }

  ridged(x: number, y: number, z: number, octaves = 4): number {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let o = 0; o < octaves; o += 1) {
      let n = 1 - Math.abs(this.noise(x, y, z));
      n *= n;
      sum += amp * n;
      norm += amp;
      x = x * 2.07 + 9.2;
      y = y * 2.07 - 3.8;
      z = z * 2.07 + 5.4;
      amp *= 0.5;
    }
    return sum / norm;
  }
}

// ---------------------------------------------------------------------------
// Terrain fields: three arcing mountain belts, one branching canyon system,
// crater rings, and flat frozen basins.  Everything is analytic on the sphere.
// ---------------------------------------------------------------------------

interface MountainBelt {
  from: number;
  to: number;
  width: number;
  strength: number;
  lat: (lon: number) => number;
}

const MOUNTAIN_BELTS: MountainBelt[] = [
  {
    from: -1.26,
    to: 1.14,
    width: 0.46,
    strength: 1,
    lat: (lon) => 0.12 - 0.52 * lon - 0.16 * Math.sin(2.25 * lon + 0.4) - 0.07 * Math.sin(5.1 * lon + 0.2),
  },
  {
    from: 0.15,
    to: 1.15,
    width: 0.37,
    strength: 0.86,
    lat: (lon) => 0.02 + 0.76 * (lon - 0.15) + 0.07 * Math.sin(5.5 * lon + 0.6),
  },
  {
    from: -1.45,
    to: -0.48,
    width: 0.31,
    strength: 0.78,
    lat: (lon) => 0.12 - 0.75 * (lon + 1.45) + 0.1 * Math.sin(5.2 * lon),
  },
];

interface MountainSample {
  mask: number;
  height: number;
}

function mountainField(noise: Simplex3D, p: Vec3, lon: number, lat: number): MountainSample {
  let beltMask = 0;
  const warp = noise.noise(p.x * 2.7 + 1.2, p.y * 2.7 - 0.4, p.z * 2.7 + 3.1);

  for (const belt of MOUNTAIN_BELTS) {
    const s = (lon - belt.from) / (belt.to - belt.from);
    if (s <= 0 || s >= 1) continue;
    const edge = smoothstep(0, 0.14, s) * (1 - smoothstep(0.86, 1, s));
    const center = belt.lat(lon) + warp * 0.052;
    const dist = Math.abs(lat - center);
    const width = belt.width * (0.84 + 0.16 * Math.sin(lon * 4.1 + belt.from * 3));
    const mask = (1 - smoothstep(width * 0.22, width, dist)) * edge * belt.strength;
    if (mask > beltMask) beltMask = mask;
  }

  if (beltMask <= 0.0001) return {mask: 0, height: 0};

  const ridge = noise.ridged(
    p.x * 3.35 + warp * 0.3 + 0.4,
    p.y * 3.35 - warp * 0.22 + 1.1,
    p.z * 3.35 + warp * 0.18 - 0.6,
    3,
  );
  const cluster = 0.55 + 0.45 * (0.5 + 0.5 * noise.noise(
    p.x * 4.4 + 8.7,
    p.y * 4.4 - 1.9,
    p.z * 4.4 + 3.3,
  ));
  const peak = Math.pow(ridge, 1.4) * cluster;
  const height = beltMask * (0.0045 + 0.071 * peak + 0.008 * ridge);
  return {mask: beltMask, height};
}

const MAIN_LON_MIN = -1.58;
const MAIN_LON_MAX = 1.58;

function mainLat(lon: number): number {
  return -0.08 + 0.15 * Math.sin(2.2 * lon + 0.9) + 0.055 * Math.sin(4.8 * lon + 0.3) +
    0.022 * Math.sin(10.4 * lon + 1.2);
}

function mainWidth(lon: number): number {
  return Math.max(
    0.02,
    0.044 + 0.018 * (0.5 + 0.5 * Math.sin(2.7 * lon + 0.2)) + 0.01 * Math.sin(7.1 * lon + 0.5),
  );
}

function mainDepth(lon: number): number {
  return 0.048 + 0.025 * (0.5 + 0.5 * Math.sin(2.2 * lon + 0.6)) + 0.012 * Math.sin(5.1 * lon + 1.1);
}

function mainWeight(lon: number): number {
  const ends = smoothstep(MAIN_LON_MIN, -1.16, lon) * (1 - smoothstep(1.12, MAIN_LON_MAX, lon));
  // A collapsed stretch near the middle breaks the clean continuous seam look.
  const pinch = 1 - 0.82 * Math.exp(-Math.pow((lon - 0.36) / 0.085, 2));
  return ends * pinch;
}

interface CanyonBranchDef {
  startLon: number;
  endLon: number;
  endLat: number;
  width: number;
  depth: number;
  curve: number;
  phase: number;
}

interface CanyonBranch extends CanyonBranchDef {
  startLat: number;
}

const BRANCH_DEFS: CanyonBranchDef[] = [
  {startLon: -0.68, endLon: -1.04, endLat: 0.42, width: 0.033, depth: 0.04, curve: 0.075, phase: 0.4},
  {startLon: 0.1, endLon: 0.43, endLat: -0.54, width: 0.03, depth: 0.036, curve: -0.065, phase: 1.1},
  {startLon: 0.62, endLon: 1.01, endLat: 0.35, width: 0.031, depth: 0.037, curve: 0.07, phase: 2},
  {startLon: -0.26, endLon: -0.48, endLat: -0.58, width: 0.026, depth: 0.03, curve: 0.045, phase: 0.7},
];

const CANYON_BRANCHES: CanyonBranch[] = BRANCH_DEFS.map((def) => ({
  ...def,
  startLat: mainLat(def.startLon),
}));

interface CanyonSample {
  field: number;
  floor: number;
  rim: number;
  carve: number;
}

interface Profile {
  field: number;
  floor: number;
  rim: number;
}

function canyonProfile(t: number): Profile {
  if (t >= 1.46) return {field: 0, floor: 0, rim: 0};
  const field = 1 - smoothstep(0.36, 1, t);
  const floor = 1 - smoothstep(0.22, 0.52, t);
  const rim = smoothstep(0.93, 1.04, t) * (1 - smoothstep(1.04, 1.42, t));
  return {field: Math.max(field, rim * 0.28), floor, rim};
}

function canyonField(noise: Simplex3D, p: Vec3, lon: number, lat: number): CanyonSample {
  let field = 0;
  let floor = 0;
  let rim = 0;
  let carve = 0;

  const mainW = mainWeight(lon);
  if (mainW > 0) {
    const warpA = noise.noise(p.x * 4.1 + 1.3, p.y * 4.1 - 2.2, p.z * 4.1 + 0.7);
    const warpB = noise.noise(p.x * 10.7 - 0.4, p.y * 10.7 + 3.3, p.z * 10.7 - 1.6);
    const center = mainLat(lon) + 0.06 * warpA + 0.022 * warpB;
    const widthVar = 0.68 + 0.34 * (0.5 + 0.5 * warpA) + 0.12 * warpB;
    const width = Math.max(0.014, mainWidth(lon) * widthVar);
    const t = Math.abs(lat - center) / width;
    if (t < 1.46) {
      const pr = canyonProfile(t);
      const depth = mainDepth(lon) * mainW;
      carve = Math.max(carve, pr.field * depth);
      field = Math.max(field, pr.field * mainW);
      floor = Math.max(floor, pr.floor * mainW);
      rim = Math.max(rim, pr.rim * mainW);
    }
  }

  for (const branch of CANYON_BRANCHES) {
    const s = (lat - branch.startLat) / (branch.endLat - branch.startLat);
    if (s <= 0 || s >= 1) continue;
    const taper = Math.pow(Math.sin(Math.PI * s), 0.45);
    const bend = noise.noise(p.x * 5.3 + branch.phase, p.y * 5.3 - 1.7, p.z * 5.3 + 2.4);
    const width = branch.width * taper * (0.75 + 0.25 * (0.5 + 0.5 * bend));
    if (width < 0.0005) continue;
    const centerLon = branch.startLon + (branch.endLon - branch.startLon) * s +
      branch.curve * Math.sin(Math.PI * s) * Math.sin(s * 2.3 + branch.phase) +
      bend * 0.018 * Math.sin(Math.PI * s);
    const t = Math.abs((lon - centerLon) * Math.cos(lat)) / width;
    if (t >= 1.46) continue;
    const pr = canyonProfile(t);
    const taperDepth = Math.pow(Math.sin(Math.PI * s), 0.32);
    const depth = branch.depth * taperDepth;
    carve = Math.max(carve, pr.field * depth);
    field = Math.max(field, pr.field * taperDepth);
    floor = Math.max(floor, pr.floor * taperDepth);
    rim = Math.max(rim, pr.rim * taperDepth);
  }

  return {
    field: clamp01(Math.max(field, rim * 0.28)),
    floor: clamp01(floor),
    rim: clamp01(rim),
    carve,
  };
}

interface CraterDef {
  lon: number;
  lat: number;
  r: number;
  depth: number;
  rim: number;
  fill: number;
}

const CRATER_DEFS: CraterDef[] = [
  {lon: 0.46, lat: 0.44, r: 0.078, depth: 0.016, rim: 0.0045, fill: 0.75},
  {lon: -0.42, lat: -0.53, r: 0.1, depth: 0.02, rim: 0.005, fill: 0.18},
  {lon: -0.94, lat: 0.05, r: 0.055, depth: 0.012, rim: 0.0035, fill: 0.65},
  {lon: 0.86, lat: 0.03, r: 0.062, depth: 0.013, rim: 0.0035, fill: 0.4},
  {lon: -0.1, lat: 0.57, r: 0.052, depth: 0.011, rim: 0.003, fill: 0.8},
  {lon: 0.24, lat: -0.56, r: 0.065, depth: 0.014, rim: 0.004, fill: 0.55},
  {lon: -1.32, lat: 0.34, r: 0.075, depth: 0.013, rim: 0.004, fill: 0.5},
  {lon: 1.22, lat: -0.35, r: 0.06, depth: 0.012, rim: 0.0035, fill: 0.35},
  {lon: 1.75, lat: 0.18, r: 0.09, depth: 0.016, rim: 0.0045, fill: 0.6},
  {lon: -1.9, lat: -0.2, r: 0.08, depth: 0.015, rim: 0.004, fill: 0.5},
  {lon: 2.5, lat: 0.35, r: 0.07, depth: 0.014, rim: 0.0035, fill: 0.7},
];

const CRATERS = CRATER_DEFS.map((def) => {
  const center = dirFromLonLat(def.lon, def.lat);
  return {...def, ...center, cosOuter: Math.cos(def.r * 1.55)};
});

interface CraterSample {
  delta: number;
  rim: number;
  fill: number;
}

function craterField(p: Vec3): CraterSample {
  let delta = 0;
  let rim = 0;
  let fill = 0;
  for (const c of CRATERS) {
    const dot = p.x * c.x + p.y * c.y + p.z * c.z;
    if (dot <= c.cosOuter) continue;
    const u = Math.acos(Math.min(1, dot)) / c.r;
    if (u < 1) {
      const bowl = Math.pow(Math.max(0, 1 - u * u), 1.25);
      delta -= c.depth * bowl * (1 - c.fill * 0.8);
      if (c.fill < 0.55) {
        delta += c.depth * 0.32 * Math.exp(-Math.pow(u / 0.18, 2));
      }
      fill = Math.max(fill, smoothstep(0.35, 0.8, c.fill) * (1 - smoothstep(0.42, 0.9, u)));
    }
    if (u < 1.55) {
      const ring = Math.exp(-Math.pow((u - 1) / 0.11, 2));
      delta += c.rim * ring * (1 - c.fill * 0.25);
      rim = Math.max(rim, ring);
    }
  }
  return {delta, rim, fill};
}

interface TerrainSample {
  h: number;
  mountainMask: number;
  mountainHeight: number;
  canyon: CanyonSample;
  crater: CraterSample;
  basin: number;
  polar: number;
}

function sampleTerrain(noise: Simplex3D, p: Vec3, lon: number, lat: number): TerrainSample {
  const base = 0.0055 * noise.fbm(p.x * 1.75 + 11.3, p.y * 1.75 - 4.1, p.z * 1.75 + 7.2, 3) + 0.0025;
  const mountain = mountainField(noise, p, lon, lat);
  const canyon = canyonField(noise, p, lon, lat);
  const crater = craterField(p);
  const polar = smoothstep(0.72, 1.2, Math.abs(lat));

  const basinNoise = 0.5 + 0.5 * noise.fbm(p.x * 1.65 + 21.4, p.y * 1.65 - 13.7, p.z * 1.65 + 6.8, 2);
  let basin = smoothstep(0.58, 0.72, basinNoise);
  basin *= 1 - smoothstep(0.08, 0.55, mountain.mask);
  basin *= 1 - smoothstep(0.15, 0.75, canyon.field);

  let h = base + 0.007 * polar;
  h += mountain.height * (1 - 0.92 * basin);
  h += crater.delta * (1 - 0.75 * mountain.mask) * (1 - 0.85 * canyon.field);
  h -= basin * 0.0045;
  h -= canyon.carve;
  h += canyon.rim * 0.0032;

  return {
    h,
    mountainMask: mountain.mask,
    mountainHeight: mountain.height,
    canyon,
    crater,
    basin,
    polar,
  };
}

// ---------------------------------------------------------------------------
// GLSL
// ---------------------------------------------------------------------------

const PLANET_VERTEX = /* glsl */ `
  attribute float aHeight;
  attribute float aRock;
  attribute float aCanyon;
  attribute float aCanyonFloor;
  attribute float aMountain;
  attribute float aLake;
  attribute float aCraterRim;
  attribute float aAO;

  varying float vHeight;
  varying float vRock;
  varying float vCanyon;
  varying float vCanyonFloor;
  varying float vMountain;
  varying float vLake;
  varying float vCraterRim;
  varying float vAO;
  varying vec3 vObjDir;
  varying vec3 vLocalPos;
  varying vec3 vViewPos;
  varying vec3 vViewNormal;

  void main() {
    vHeight = aHeight;
    vRock = aRock;
    vCanyon = aCanyon;
    vCanyonFloor = aCanyonFloor;
    vMountain = aMountain;
    vLake = aLake;
    vCraterRim = aCraterRim;
    vAO = aAO;
    vObjDir = normalize(position);
    vLocalPos = position;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mvPosition.xyz;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PLANET_FRAGMENT = /* glsl */ `
  uniform vec3 uLightDir;
  uniform float uGlowBoost;
  uniform float uBump;
  uniform float uTime;

  varying float vHeight;
  varying float vRock;
  varying float vCanyon;
  varying float vCanyonFloor;
  varying float vMountain;
  varying float vLake;
  varying float vCraterRim;
  varying float vAO;
  varying vec3 vObjDir;
  varying vec3 vLocalPos;
  varying vec3 vViewPos;
  varying vec3 vViewNormal;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float vnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i);
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm3(vec3 p) {
    float n = 0.5 * vnoise(p);
    p = p * 2.03 + vec3(17.1, 4.2, 8.3);
    n += 0.25 * vnoise(p);
    p = p * 2.03 + vec3(3.7, 11.1, 5.5);
    n += 0.125 * vnoise(p);
    return n / 0.875;
  }

  void main() {
    vec3 p = normalize(vObjDir);
    vec3 N0 = normalize(vViewNormal);
    vec3 V = normalize(-vViewPos);
    vec3 L = normalize(uLightDir);

    // Large, medium and fine procedural fields.  All of them are sampled in
    // object space, so they rotate with the mesh and never cross a UV seam.
    float macro = fbm3(p * 3.3 + vec3(1.7, 0.3, -2.1));
    float m01 = macro * 0.5 + 0.5;
    float mid = vnoise(p * 9.0 + vec3(4.1, 7.7, 2.2));
    float fine = vnoise(p * 38.0 + vec3(-2.3, 1.4, 6.1));
    vec3 wp = p + 0.07 * vec3(
      vnoise(p * 2.3 + vec3(1.1, 5.2, 2.7)) - 0.5,
      vnoise(p * 2.3 + vec3(7.3, 0.8, 4.1)) - 0.5,
      vnoise(p * 2.3 + vec3(3.9, 2.6, 8.2)) - 0.5
    );
    float wind = vnoise(vec3(wp.x * 6.0, wp.y * 15.0, wp.z * 6.0) + vec3(5.3, 1.1, 2.4)) * 0.65
               + vnoise(vec3(wp.x * 14.0, wp.y * 26.0, wp.z * 14.0) + vec3(2.7, 7.3, 0.4)) * 0.35;

    float lon = atan(p.x, p.z);
    float lat = asin(clamp(p.y, -1.0, 1.0));
    float polar = smoothstep(0.72, 1.2, abs(lat));

    // Fracture network: the zero-contours of two different frequencies of
    // 3D noise give long, thin, connected ice fractures without any UVs.
    float crackA = 1.0 - smoothstep(0.0, 0.016, abs(vnoise(p * 15.0 + vec3(3.1, 5.2, 1.7)) - 0.5));
    float crackB = 1.0 - smoothstep(0.0, 0.009, abs(vnoise(p * 31.0 + vec3(-1.7, 2.9, 7.3)) - 0.5));
    float iceMask = 1.0 - smoothstep(0.28, 0.68, vRock);
    float crackPresence = smoothstep(0.38, 0.66, vnoise(p * 3.6 + vec3(6.3, 1.7, 4.4)));
    float crackGate = smoothstep(0.36, 0.6, vnoise(p * 12.0 + vec3(2.8, 8.4, 5.1)));
    float crack = max(crackA * 0.8, crackB * 0.42) * iceMask * (1.0 - 0.55 * smoothstep(0.25, 0.8, vLake));
    crack *= (0.12 + 0.88 * crackGate) * (0.18 + 0.82 * crackPresence);

    // ---------------------------------------------------------------------
    // Material selection: flat ice, dark rock, frozen lake, canyon strata.
    // ---------------------------------------------------------------------
    float rockField = clamp(vRock + (macro - 0.5) * 0.1 + (mid - 0.5) * 0.05, 0.0, 1.0);
    float rock = smoothstep(0.15, 0.68, rockField);

    // Low-saturation, cold photographic palette.  Values are linear; the
    // OutputPass applies ACES and sRGB once for the whole frame.
    vec3 snowCol = vec3(0.37, 0.43, 0.5);
    vec3 icePale = vec3(0.19, 0.24, 0.3);
    vec3 iceBlue = vec3(0.068, 0.098, 0.138);
    vec3 deepBlue = vec3(0.014, 0.026, 0.043);
    vec3 lakeCol = vec3(0.055, 0.075, 0.098);
    vec3 rockDark = vec3(0.043, 0.057, 0.077);
    vec3 rockLight = vec3(0.16, 0.197, 0.24);

    float iceMix = m01 * 0.58 + mid * 0.26 + wind * 0.16;
    vec3 iceCol = mix(iceBlue, icePale, smoothstep(0.25, 0.64, iceMix));
    float snowAmount = smoothstep(0.42, 0.7, 0.48 * mid + 0.22 * wind + 0.18 * m01 + 0.28 * polar);
    iceCol = mix(iceCol, snowCol, snowAmount * 0.92);
    float drift = smoothstep(0.48, 0.72, wind);
    float blueWindow = smoothstep(0.46, 0.24, wind);
    iceCol = mix(iceCol, snowCol, 0.3 * drift);
    iceCol = mix(iceCol, iceBlue, 0.16 * blueWindow * (1.0 - snowAmount));
    // Thick, clean polar ice caps read as the coldest, whitest part of the
    // globe and give the planet a clear north-south axis.
    iceCol = mix(iceCol, snowCol, smoothstep(0.62, 0.96, abs(lat)) * 0.62);
    float frost = 0.55 * mid + 0.45 * fine;
    iceCol *= (0.92 + 0.15 * wind) * (0.9 + 0.2 * frost);

    // Rock: blue-grey stone with broad, soft mottling (no fine black speckle).
    float rockLum = 0.62 * vnoise(p * 6.4 + vec3(11.0, 3.2, 5.8))
                  + 0.38 * vnoise(p * 15.0 + vec3(2.1, 9.4, 1.3));
    vec3 rockCol = mix(rockDark, rockLight, smoothstep(0.24, 0.8, rockLum));
    rockCol *= 0.82 + 0.36 * m01;
    rockCol *= 0.95 + 0.1 * vnoise(p * 60.0 + vec3(9.2, 1.8, 4.4));
    float strata = 0.5 + 0.5 * sin(
      (vLocalPos.y + 0.055 * sin(p.x * 8.0 + p.z * 3.0)) * 58.0
      + vnoise(p * 14.0 + vec3(1.2, 3.4, 5.6)) * 5.0
    );

    vec3 albedo = mix(iceCol, rockCol, rock);

    // Exposed icy rim and layered wall material around the canyon.
    float rimBand = smoothstep(0.015, 0.2, vCanyon) * (1.0 - smoothstep(0.2, 0.6, vCanyon));
    albedo = mix(albedo, vec3(0.25, 0.33, 0.42), rimBand * 0.24);
    float floorMask = smoothstep(0.38, 0.92, vCanyonFloor);
    albedo = mix(albedo, deepBlue, floorMask * 0.88);
    float wallMask = smoothstep(0.08, 0.36, vCanyon) * (1.0 - floorMask);
    albedo = mix(albedo, rockCol * (0.66 + 0.42 * strata), wallMask * 0.68);

    // Snow caps on the highest, lit ridges; mostly bare rock remains.
    float snowCap = smoothstep(0.045, 0.075, vHeight) * smoothstep(0.48, 0.72, mid) * (1.0 - 0.45 * rock);
    albedo = mix(albedo, snowCol, snowCap * 0.76);
    albedo = mix(albedo, vec3(0.24, 0.31, 0.39), vCraterRim * 0.22);

    // Frozen lakes: desaturated deep blue-grey, with a soft frost rim and a
    // slightly darker centre rather than a flat sticker-blue fill.
    float lakeMask = smoothstep(0.16, 0.82, vLake);
    float lakeShore = smoothstep(0.03, 0.24, vLake) * (1.0 - smoothstep(0.24, 0.58, vLake));
    albedo = mix(albedo, lakeCol * (0.88 + 0.22 * mid), lakeMask);
    albedo = mix(albedo, vec3(0.21, 0.26, 0.32), lakeShore * 0.35);
    albedo = mix(albedo, mix(deepBlue, iceBlue, 0.3), crack * 0.18);
    albedo *= mix(0.72, 1.0, vAO);

    // ---------------------------------------------------------------------
    // Procedural bump: derivative-based perturbation of the view normal.
    // ---------------------------------------------------------------------
    float rockRough = vnoise(p * 58.0 + vec3(-3.0, 5.2, 8.8)) - 0.5;
    float iceDetail = 0.28 * wind + 0.15 * mid + 0.06 * fine - 0.16 * crack;
    float rockDetail = 0.45 * rockRough + 0.3 * mid + 0.25 * wind;
    float detailH = mix(iceDetail, rockDetail, rock);
    vec3 dpdx = dFdx(vViewPos);
    vec3 dpdy = dFdy(vViewPos);
    float dBx = dFdx(detailH);
    float dBy = dFdy(detailH);
    vec3 r1 = cross(dpdy, N0);
    vec3 r2 = cross(N0, dpdx);
    float det = dot(dpdx, r1);
    vec3 surfGrad = sign(det) * (dBx * r1 + dBy * r2);
    vec3 N = normalize(abs(det) * N0 - surfGrad * uBump);

    // ---------------------------------------------------------------------
    // Lighting: one cold-white distant star, tiny ambient, sharp terminator.
    // ---------------------------------------------------------------------
    float ndl = dot(N, L);
    float ndv = max(dot(N, V), 0.0);
    float day = smoothstep(-0.04, 0.04, ndl);
    float diffuse = max(ndl, 0.0) * day;
    vec3 sunCol = vec3(0.89, 0.95, 1.0);

    vec3 ambient = vec3(0.03, 0.045, 0.065) * (0.3 + 0.7 * day);
    vec3 col = albedo * (ambient + sunCol * diffuse * 2.0);

    // Matte ice: only a broad, low-energy highlight survives; rock is nearly
    // diffuse, while the frozen lakes keep a soft, wider sheen (never a mirror).
    vec3 H = normalize(L + V);
    float ndh = max(dot(N, H), 0.0);
    float gloss = (1.0 - rock) * mix(0.08, 0.32, lakeMask);
    float specPower = mix(5.0, 32.0, gloss);
    float specStrength = mix(0.008, 0.11, gloss);
    float spec = pow(ndh, specPower) * specStrength;
    col += sunCol * spec * day;
    col += sunCol * pow(ndh, 8.0) * 0.022 * (1.0 - rock) * day;
    // A tight, low-energy glint on the smoothest frozen lakes only.
    col += sunCol * pow(ndh, 70.0) * lakeMask * 0.34 * day;

    // Faint cold sheen at grazing angles on ice.
    float fres = pow(1.0 - ndv, 5.0);
    col += vec3(0.008, 0.015, 0.024) * fres * (1.0 - rock) * (0.3 + 0.7 * day);

    // Crevice glow.  In daylight it is almost invisible; on the night side a
    // restrained blue-cyan line survives.  Success makes it brighten slowly.
    float core = pow(smoothstep(0.58, 0.98, vCanyonFloor), 2.0);
    float night = 1.0 - smoothstep(0.0, 0.34, ndl);
    float glowBase = core * night * night * 0.08;
    float glowSuccess = core * uGlowBoost * (0.1 + 0.25 * night);
    col += vec3(0.075, 0.52, 0.74) * (glowBase + glowSuccess);

    // Very subtle brightening at canyon lips to catch the star.
    col += sunCol * rimBand * 0.022 * diffuse;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ATMOSPHERE_VERTEX = /* glsl */ `
  varying vec3 vViewNormal;
  varying vec3 vViewPos;

  void main() {
    vViewNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const ATMOSPHERE_FRAGMENT = /* glsl */ `
  uniform vec3 uLightDir;
  uniform float uAtmoBoost;

  varying vec3 vViewNormal;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vViewNormal);
    vec3 V = normalize(-vViewPos);
    vec3 L = normalize(uLightDir);
    float rim = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 3.8);
    float day = smoothstep(-0.8, 0.2, dot(N, L));
    float strength = mix(0.17, 1.0, day);
    vec3 col = vec3(0.3, 0.56, 0.76) * rim * strength * (0.55 + 0.45 * uAtmoBoost);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const STAR_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aPhase;
  attribute float aBrightness;
  attribute vec3 aColor;

  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio;
    float breath = 0.72 + 0.28 * sin(uTime * (0.2 + 0.26 * aPhase) + aPhase * 43.0);
    vAlpha = aBrightness * breath;
    vColor = aColor;
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    float soft = 1.0 - smoothstep(0.08, 0.5, d);
    soft = pow(soft, 1.5);
    gl_FragColor = vec4(vColor, soft * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------
// Scene assembly
// ---------------------------------------------------------------------------

interface StarDef {
  x: number;
  y: number;
  z: number;
  size: number;
  phase: number;
  brightness: number;
  r: number;
  g: number;
  b: number;
}

function buildStarsGeometry(stars: StarDef[]): any {
  const count = stars.length;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const brightness = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const s = stars[i];
    positions[i * 3] = s.x;
    positions[i * 3 + 1] = s.y;
    positions[i * 3 + 2] = s.z;
    sizes[i] = s.size;
    phases[i] = s.phase;
    brightness[i] = s.brightness;
    colors[i * 3] = s.r;
    colors[i * 3 + 1] = s.g;
    colors[i * 3 + 2] = s.b;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function starColor(random: () => number): {r: number; g: number; b: number} {
  const pick = random();
  if (pick < 0.055) return {r: 0.56, g: 0.76, b: 1};
  if (pick < 0.11) return {r: 0.96, g: 0.9, b: 0.82};
  if (pick < 0.3) return {r: 0.72, g: 0.83, b: 0.96};
  return {r: 0.82, g: 0.89, b: 0.98};
}

export function mount(canvas: HTMLCanvasElement, options: ColdUniverseOptions = {}): ColdUniverseHandle {
  const startTime = performance.now();
  const reducedMotionOption = Boolean(options.reducedMotion);
  const motionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let reducedMotion = reducedMotionOption || Boolean(motionQuery?.matches);

  let renderer: any;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    throw new Error('WebGL is unavailable');
  }

  renderer.setClearColor(CLEAR_COLOR, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(CLEAR_COLOR);
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 260);

  // HDR render path: ACES + sRGB happen once in OutputPass, after a very light
  // bloom has taken the edge off the brightest snow and stars.  The composer
  // is sized in applyLayout() so it always follows the canvas and its DPR.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.11, 0.35, 0.66);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  composer.renderTarget1.samples = 4;
  composer.renderTarget2.samples = 4;

  let disposed = false;
  let rafId = 0;
  let lastFrame = 0;
  let elapsed = 0;
  let baseDistance = 4.4;
  let width = Math.max(1, canvas.clientWidth || 1);
  let height = Math.max(1, canvas.clientHeight || 1);
  let isMobile = window.innerWidth < 768;
  let dpr = 1;
  let focusTarget = 0;
  let focusCurrent = 0;
  let pointerTargetX = 0;
  let pointerTargetY = 0;
  let pointerX = 0;
  let pointerY = 0;
  let successStarted = false;
  let successElapsed = 0;
  let glow = 0;

  // ---- Lights (one main star + tiny ambient; only standard materials use it)
  const ambient = new THREE.AmbientLight(0x1b2b3c, 0.22);
  scene.add(ambient);
  const starLight = new THREE.DirectionalLight(0xe8f3ff, 2.25);
  starLight.position.copy(LIGHT_DIR_WORLD).multiplyScalar(12);
  scene.add(starLight);
  scene.add(starLight.target);

  // ---- Planet -------------------------------------------------------------
  const tiltGroup = new THREE.Group();
  tiltGroup.rotation.z = TILT_RAD;
  scene.add(tiltGroup);

  const spinGroup = new THREE.Group();
  tiltGroup.add(spinGroup);

  const widthSegments = 1024;
  const heightSegments = 512;
  const geometry = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  const noise = new Simplex3D(20261218);

  const vertexCount = geometry.attributes.position.count;
  const heights = new Float32Array(vertexCount);
  const terrainSamples: TerrainSample[] = new Array(vertexCount);
  const positionAttribute = geometry.attributes.position;

  for (let i = 0; i < vertexCount; i += 1) {
    const px = positionAttribute.getX(i);
    const py = positionAttribute.getY(i);
    const pz = positionAttribute.getZ(i);
    const len = Math.hypot(px, py, pz) || 1;
    const p = {x: px / len, y: py / len, z: pz / len};
    const lon = Math.atan2(p.x, p.z);
    const lat = Math.asin(clamp(p.y, -1, 1));
    const sample = sampleTerrain(noise, p, lon, lat);
    terrainSamples[i] = sample;
    heights[i] = sample.h;
    const radius = 1 + sample.h;
    positionAttribute.setXYZ(i, p.x * radius, p.y * radius, p.z * radius);
  }
  positionAttribute.needsUpdate = true;
  geometry.computeVertexNormals();

  // Weld the normals across the longitude seam (SphereGeometry duplicates the
  // first/last column).  Terrain fields are functions of 3D position, so the
  // attributes on both sides already match.
  const normalAttribute = geometry.attributes.normal;
  for (let iy = 0; iy <= heightSegments; iy += 1) {
    const a = iy * (widthSegments + 1);
    const b = a + widthSegments;
    for (let c = 0; c < 3; c += 1) {
      const avg = (normalAttribute.getComponent(a, c) + normalAttribute.getComponent(b, c)) * 0.5;
      normalAttribute.setComponent(a, c, avg);
      normalAttribute.setComponent(b, c, avg);
    }
  }
  normalAttribute.needsUpdate = true;

  // Soften single-vertex lighting spikes from the finest ridged octave.  The
  // ridges remain sharp; this only stops one-triangle highlights from reading
  // as white noise at 1:1.
  const rowLength = widthSegments + 1;
  const normalArray = normalAttribute.array as Float32Array;
  const smoothedNormals = new Float32Array(normalArray);
  for (let iy = 1; iy < heightSegments; iy += 1) {
    for (let ix = 0; ix < widthSegments; ix += 1) {
      const idx = iy * rowLength + ix;
      const left = iy * rowLength + ((ix - 1 + widthSegments) % widthSegments);
      const right = iy * rowLength + ((ix + 1) % widthSegments);
      const up = (iy - 1) * rowLength + ix;
      const down = (iy + 1) * rowLength + ix;
      let nx = normalArray[idx * 3] * 0.5 + (normalArray[left * 3] + normalArray[right * 3] + normalArray[up * 3] + normalArray[down * 3]) * 0.125;
      let ny = normalArray[idx * 3 + 1] * 0.5 + (normalArray[left * 3 + 1] + normalArray[right * 3 + 1] + normalArray[up * 3 + 1] + normalArray[down * 3 + 1]) * 0.125;
      let nz = normalArray[idx * 3 + 2] * 0.5 + (normalArray[left * 3 + 2] + normalArray[right * 3 + 2] + normalArray[up * 3 + 2] + normalArray[down * 3 + 2]) * 0.125;
      const length = Math.hypot(nx, ny, nz) || 1;
      nx /= length;
      ny /= length;
      nz /= length;
      smoothedNormals[idx * 3] = nx;
      smoothedNormals[idx * 3 + 1] = ny;
      smoothedNormals[idx * 3 + 2] = nz;
      const seam = iy * rowLength + widthSegments;
      smoothedNormals[seam * 3] = nx;
      smoothedNormals[seam * 3 + 1] = ny;
      smoothedNormals[seam * 3 + 2] = nz;
    }
  }
  normalArray.set(smoothedNormals);
  normalAttribute.needsUpdate = true;

  const aRock = new Float32Array(vertexCount);
  const aCanyon = new Float32Array(vertexCount);
  const aCanyonFloor = new Float32Array(vertexCount);
  const aMountain = new Float32Array(vertexCount);
  const aLake = new Float32Array(vertexCount);
  const aCraterRim = new Float32Array(vertexCount);
  const aAO = new Float32Array(vertexCount);
  let visibleVerts = 0;
  let rockVerts = 0;
  let lakeVerts = 0;
  let canyonVerts = 0;

  for (let i = 0; i < vertexCount; i += 1) {
    const px = positionAttribute.getX(i);
    const py = positionAttribute.getY(i);
    const pz = positionAttribute.getZ(i);
    const len = Math.hypot(px, py, pz) || 1;
    const dir = {x: px / len, y: py / len, z: pz / len};
    const sample = terrainSamples[i];
    const nx = normalAttribute.getX(i);
    const ny = normalAttribute.getY(i);
    const nz = normalAttribute.getZ(i);
    const nDotD = clamp(nx * dir.x + ny * dir.y + nz * dir.z, 0, 1);
    const slope = 1 - nDotD;

    const macro01 = 0.5 + 0.5 * noise.fbm(
      dir.x * 5.9 + 2.3,
      dir.y * 5.9 - 3.7,
      dir.z * 5.9 + 1.9,
      2,
    );

    let lake = sample.basin * (1 - smoothstep(0.004, 0.035, slope)) *
      (1 - smoothstep(0.25, 0.8, sample.canyon.field));
    lake = Math.max(lake, sample.crater.fill * (1 - smoothstep(0.012, 0.08, slope)));
    lake *= 1 - sample.polar * 0.7;
    lake = clamp01(lake);

    // Rock follows the three mountain systems, but is driven by slope: steep
    // ridge faces stay bare, gentler high slopes hold snow.  This gives a
    // coherent snowline instead of dark blobs stamped on the ice.
    let rock = smoothstep(0.008, 0.038, slope);
    const beltRock = smoothstep(0.01, 0.22, sample.mountainMask) *
      smoothstep(0.002, 0.018, slope);
    rock = Math.max(rock, beltRock);
    rock = Math.max(rock, sample.crater.rim * smoothstep(0.35, 0.65, macro01) * 0.9);
    rock *= 1 - sample.canyon.floor * 0.95;
    rock *= 1 - sample.crater.fill * 0.95;
    rock *= 1 - lake * 0.9;
    rock *= 1 - sample.polar * 0.72;
    rock = clamp01(smoothstep(0.008, 0.37, rock));

    // Ambient occlusion from the displaced height field: valleys, canyon
    // floors and the feet of mountains collect soft darkness.
    const row = Math.floor(i / (widthSegments + 1));
    const col = i % (widthSegments + 1);
    const rowStart = row * (widthSegments + 1);
    const left = rowStart + ((col - 1 + widthSegments) % widthSegments);
    const right = rowStart + ((col + 1) % widthSegments);
    const up = Math.max(0, row - 1) * (widthSegments + 1) + col;
    const down = Math.min(heightSegments, row + 1) * (widthSegments + 1) + col;
    const avgNeighbor = (heights[left] + heights[right] + heights[up] + heights[down]) * 0.25;
    const concavity = avgNeighbor - sample.h;
    const ao = clamp(1 - concavity * 36, 0.25, 1);

    aRock[i] = rock;
    aCanyon[i] = sample.canyon.field;
    aCanyonFloor[i] = sample.canyon.floor;
    aMountain[i] = clamp01(sample.mountainHeight / 0.07);
    aLake[i] = lake;
    aCraterRim[i] = sample.crater.rim;
    aAO[i] = ao;

    if (dir.z > 0.05) {
      visibleVerts += 1;
      if (rock > 0.5) rockVerts += 1;
      if (lake > 0.3) lakeVerts += 1;
      if (sample.canyon.field > 0.2) canyonVerts += 1;
    }
  }

  // A light blur of the material mask removes stair-stepped rock edges that
  // the per-vertex slope test would otherwise leave between snow and stone.
  const smoothedRock = new Float32Array(aRock);
  for (let iy = 1; iy < heightSegments; iy += 1) {
    for (let ix = 0; ix < widthSegments; ix += 1) {
      const idx = iy * rowLength + ix;
      const left = iy * rowLength + ((ix - 1 + widthSegments) % widthSegments);
      const right = iy * rowLength + ((ix + 1) % widthSegments);
      const up = (iy - 1) * rowLength + ix;
      const down = (iy + 1) * rowLength + ix;
      const blurred = aRock[idx] * 0.5 + (aRock[left] + aRock[right] + aRock[up] + aRock[down]) * 0.125;
      smoothedRock[idx] = blurred;
      smoothedRock[iy * rowLength + widthSegments] = blurred;
    }
  }
  aRock.set(smoothedRock);

  geometry.setAttribute('aHeight', new THREE.BufferAttribute(heights, 1));
  geometry.setAttribute('aRock', new THREE.BufferAttribute(aRock, 1));
  geometry.setAttribute('aCanyon', new THREE.BufferAttribute(aCanyon, 1));
  geometry.setAttribute('aCanyonFloor', new THREE.BufferAttribute(aCanyonFloor, 1));
  geometry.setAttribute('aMountain', new THREE.BufferAttribute(aMountain, 1));
  geometry.setAttribute('aLake', new THREE.BufferAttribute(aLake, 1));
  geometry.setAttribute('aCraterRim', new THREE.BufferAttribute(aCraterRim, 1));
  geometry.setAttribute('aAO', new THREE.BufferAttribute(aAO, 1));
  geometry.computeBoundingSphere();

  const sharedLightUniform = {value: new THREE.Vector3().copy(LIGHT_DIR_WORLD)};
  const planetMaterial = new THREE.ShaderMaterial({
    vertexShader: PLANET_VERTEX,
    fragmentShader: PLANET_FRAGMENT,
    uniforms: {
      uLightDir: sharedLightUniform,
      uGlowBoost: {value: 0},
      uBump: {value: 0.008},
      uTime: {value: 0},
    },
  });
  const planet = new THREE.Mesh(geometry, planetMaterial);
  planet.frustumCulled = false;
  spinGroup.add(planet);

  const atmosphereGeometry = new THREE.SphereGeometry(1.024, 96, 64);
  const atmosphereMaterial = new THREE.ShaderMaterial({
    vertexShader: ATMOSPHERE_VERTEX,
    fragmentShader: ATMOSPHERE_FRAGMENT,
    uniforms: {
      uLightDir: sharedLightUniform,
      uAtmoBoost: {value: 0},
    },
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
  const atmosphere = new THREE.Mesh(atmosphereGeometry, atmosphereMaterial);
  atmosphere.renderOrder = 3;
  atmosphere.frustumCulled = false;
  tiltGroup.add(atmosphere);

  // ---- One small, dim moon drifting in the distance ------------------------
  const moonBaseX = -4.7;
  const moonBaseY = 2.55;
  const moonBaseZ = -14;
  const moonGeometry = new THREE.SphereGeometry(0.072, 32, 24);
  const moonMaterial = new THREE.MeshStandardMaterial({
    color: 0x425262,
    roughness: 0.94,
    metalness: 0,
    emissive: 0x020508,
    emissiveIntensity: 1,
  });
  const moon = new THREE.Mesh(moonGeometry, moonMaterial);
  moon.position.set(moonBaseX, moonBaseY, moonBaseZ);
  scene.add(moon);

  // ---- Stars --------------------------------------------------------------
  const starRandom = mulberry32(0x5a17c0de);
  let starMaterial: any = null;
  starMaterial = new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    uniforms: {
      uTime: {value: 0},
      uPixelRatio: {value: 1},
    },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  // The camera layout must exist before bright stars are unprojected into it.
  applyLayout();

  const starGroup = new THREE.Group();
  scene.add(starGroup);
  const starMeshes: any[] = [];

  function addStarLayer(stars: StarDef[], renderOrder: number): void {
    if (!stars.length) return;
    const geo = buildStarsGeometry(stars);
    const points = new THREE.Points(geo, starMaterial);
    points.frustumCulled = false;
    points.renderOrder = renderOrder;
    starGroup.add(points);
    starMeshes.push(points);
  }

  function coneStars(
    count: number,
    distMin: number,
    distMax: number,
    sizeMin: number,
    sizeMax: number,
    brightMin: number,
    brightMax: number,
    halfAngle: number,
  ): StarDef[] {
    const result: StarDef[] = [];
    const cosMin = Math.cos(halfAngle * DEG);
    for (let i = 0; i < count; i += 1) {
      const cosTheta = cosMin + starRandom() * (1 - cosMin);
      const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
      const phi = starRandom() * TAU;
      const dist = distMin + starRandom() * (distMax - distMin);
      const c = starColor(starRandom);
      result.push({
        x: Math.sin(phi) * sinTheta * dist,
        y: Math.cos(phi) * sinTheta * dist,
        z: 5.4 - cosTheta * dist,
        size: sizeMin + Math.pow(starRandom(), 2.2) * (sizeMax - sizeMin),
        phase: starRandom(),
        brightness: brightMin + starRandom() * (brightMax - brightMin),
        r: c.r,
        g: c.g,
        b: c.b,
      });
    }
    return result;
  }

  const farCone = 22;
  const farCount = 620;
  const nearCount = 80;
  addStarLayer(
    coneStars(farCount, 45, 92, 1.6, 3.4, 0.55, 0.9, farCone),
    -3,
  );
  addStarLayer(
    coneStars(nearCount, 7.5, 14, 2.2, 4.4, 0.68, 1.0, farCone),
    -2,
  );

  // A handful (4 desktop / 3 mobile) of slightly brighter stars, placed by
  // unprojecting a few screen fractions so they are actually in frame.
  const brightFractions = isMobile
    ? [[0.14, 0.09], [0.84, 0.07], [0.16, 0.33]]
    : [[0.12, 0.16], [0.42, 0.08], [0.07, 0.78], [0.94, 0.92], [0.62, 0.04]];
  const brightStars: StarDef[] = [];
  for (let i = 0; i < brightFractions.length; i += 1) {
    const [fx, fy] = brightFractions[i];
    const ndc = new THREE.Vector3(fx * 2 - 1, 1 - fy * 2, 0.5).unproject(camera);
    const dir = ndc.sub(camera.position).normalize();
    const dist = 28 + i * 5.5;
    const c = starColor(starRandom);
    brightStars.push({
      x: camera.position.x + dir.x * dist,
      y: camera.position.y + dir.y * dist,
      z: camera.position.z + dir.z * dist,
      size: 4.6 + starRandom() * 2.4,
      phase: starRandom(),
      brightness: 0.96 + starRandom() * 0.04,
      r: c.r,
      g: c.g,
      b: c.b,
    });
  }
  addStarLayer(brightStars, -1);

  // ---- Layout / resize -----------------------------------------------------
  function applyLayout(): void {
    width = Math.max(1, canvas.clientWidth || 1);
    height = Math.max(1, canvas.clientHeight || 1);
    isMobile = window.innerWidth < 768;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(dpr);
    composer.setSize(width, height);
    starMaterial.uniforms.uPixelRatio.value = dpr;

    camera.fov = CAMERA_FOV;
    camera.near = 0.1;
    camera.far = 260;

    const stacked = width < 1280 || width / height < 1.4;
    let diameter: number;
    let centerX: number;
    let centerY: number;

    const canvasRect = canvas.getBoundingClientRect();
    let obstacleTop = height * 0.42;
    let obstacleRight = width * 0.45;
    if (options.obstacle) {
      const rect = options.obstacle.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        obstacleTop = rect.top - canvasRect.top;
        obstacleRight = rect.right - canvasRect.left;
      }
    }

    if (stacked) {
      // Phones (and narrow/portrait screens): the planet is centred above the
      // card and pushed up so that its lower arc emerges above the glass.
      diameter = Math.min(width * 1.15, height * 0.62);
      const bottomLimit = Math.min(height * 0.36, obstacleTop - 18);
      centerX = width / 2;
      centerY = bottomLimit - diameter / 2;
    } else {
      // Desktop: right-of-centre, slightly above the vertical middle, with a
      // sliver of the limb leaving the right edge of the viewport.
      diameter = Math.min(window.innerHeight * 0.74, height * 0.86);
      const rightEdge = width * 1.03;
      const safeDiameter = rightEdge - obstacleRight - 26;
      if (safeDiameter > width * 0.25) diameter = Math.min(diameter, safeDiameter);
      centerX = rightEdge - diameter / 2;
      centerY = height * 0.455;
    }

    const tanHalf = Math.tan((CAMERA_FOV * DEG) / 2);
    const ndcRadius = diameter / height;
    baseDistance = Math.sqrt(1 + 1 / Math.pow(ndcRadius * tanHalf, 2));
    camera.position.set(0, 0, baseDistance);
    camera.lookAt(0, 0, 0);

    const dx = centerX - width / 2;
    const dy = centerY - height / 2;
    camera.setViewOffset(width, height, -dx, -dy, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  // ---- Update loop ---------------------------------------------------------
  function updateCamera(): void {
    const dolly = successStarted
      ? baseDistance * (1 - 0.13 * smoothstep(0, 1, successElapsed / (SUCCESS_MS / 1000)))
      : baseDistance;
    camera.position.set(pointerX * 0.03, pointerY * 0.024, dolly);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    sharedLightUniform.value.copy(LIGHT_DIR_WORLD).transformDirection(camera.matrixWorldInverse);
  }

  function renderNow(): void {
    updateCamera();
    composer.render();
  }

  function update(dt: number): void {
    elapsed += dt;
    const spin = elapsed * (TAU / SPIN_PERIOD_SEC);
    spinGroup.rotation.y = spin;
    moon.position.x = moonBaseX + Math.sin(elapsed * 0.022) * 0.45;
    moon.position.y = moonBaseY + Math.sin(elapsed * 0.013 + 1.2) * 0.15;
    moon.rotation.y = elapsed * 0.03;

    const follow = 1 - Math.exp(-dt * 2.4);
    pointerX += (pointerTargetX - pointerX) * follow;
    pointerY += (pointerTargetY - pointerY) * follow;

    const focusFollow = 1 - Math.exp(-dt * 4.2);
    focusCurrent += (focusTarget - focusCurrent) * focusFollow;

    if (successStarted) {
      successElapsed = Math.min(SUCCESS_MS / 1000, successElapsed + dt);
    }
    const successT = successStarted ? smoothstep(0, 1, successElapsed / (SUCCESS_MS / 1000)) : 0;
    glow = successT;
    planetMaterial.uniforms.uGlowBoost.value = glow;
    planetMaterial.uniforms.uTime.value = elapsed;
    atmosphereMaterial.uniforms.uAtmoBoost.value = Math.max(focusCurrent, successT * 0.7);
    starMaterial.uniforms.uTime.value = elapsed;
  }

  function frame(now: number): void {
    rafId = 0;
    if (disposed || reducedMotion || document.hidden) return;
    const dt = lastFrame ? Math.min(0.05, Math.max(0, (now - lastFrame) / 1000)) : 0;
    lastFrame = now;
    update(dt);
    renderNow();
    rafId = window.requestAnimationFrame(frame);
  }

  function startLoop(): void {
    if (disposed || reducedMotion || document.hidden || rafId) return;
    lastFrame = performance.now();
    rafId = window.requestAnimationFrame(frame);
  }

  function stopLoop(): void {
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = 0;
  }

  function refreshLayout(): void {
    if (disposed) return;
    applyLayout();
    renderNow();
  }

  function onPointerMove(event: PointerEvent): void {
    if (reducedMotion) return;
    pointerTargetX = clamp((event.clientX / window.innerWidth) * 2 - 1, -1, 1);
    pointerTargetY = -clamp((event.clientY / window.innerHeight) * 2 - 1, -1, 1);
  }

  function resetPointer(): void {
    pointerTargetX = 0;
    pointerTargetY = 0;
  }

  function onVisibilityChange(): void {
    if (document.hidden) {
      stopLoop();
    } else if (!reducedMotion) {
      startLoop();
    }
  }

  function onMotionPreferenceChange(): void {
    reducedMotion = reducedMotionOption || Boolean(motionQuery?.matches);
    if (reducedMotion) {
      stopLoop();
      pointerX = 0;
      pointerY = 0;
      pointerTargetX = 0;
      pointerTargetY = 0;
      focusCurrent = 0;
      focusTarget = 0;
      atmosphereMaterial.uniforms.uAtmoBoost.value = 0;
      renderNow();
    } else {
      startLoop();
    }
  }

  function onContextLost(event: Event): void {
    event.preventDefault();
    if (disposed) return;
    stopLoop();
    options.onUnavailable?.();
  }

  window.addEventListener('pointermove', onPointerMove, {passive: true});
  window.addEventListener('blur', resetPointer);
  document.documentElement.addEventListener('pointerleave', resetPointer);
  document.addEventListener('visibilitychange', onVisibilityChange);
  canvas.addEventListener('webglcontextlost', onContextLost, false);
  if (motionQuery) motionQuery.addEventListener('change', onMotionPreferenceChange);

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      applyLayout();
      renderNow();
    });
    resizeObserver.observe(canvas);
    if (options.obstacle) resizeObserver.observe(options.obstacle);
  }
  window.addEventListener('resize', refreshLayout);

  // First frame.  In reduced-motion mode the loop never starts: the scene is
  // a still frame that only redraws when the layout changes.
  update(0);
  renderNow();
  options.onReady?.();

  if (typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
    const genMs = Math.round(performance.now() - startTime);
    console.info(
      `[ColdUniverse] ${vertexCount} verts, generated in ${genMs}ms; ` +
      `visible rock ${(rockVerts / Math.max(1, visibleVerts) * 100).toFixed(1)}%, ` +
      `lake ${(lakeVerts / Math.max(1, visibleVerts) * 100).toFixed(1)}%, ` +
      `canyon ${(canyonVerts / Math.max(1, visibleVerts) * 100).toFixed(1)}%`,
    );
  }

  startLoop();

  const handle: ColdUniverseHandle = {
    setFocus(focused: boolean): void {
      focusTarget = focused ? 1 : 0;
    },
    enterSuccess(): void {
      if (disposed || reducedMotion || successStarted) return;
      successStarted = true;
      successElapsed = 0;
      startLoop();
    },
    refreshLayout,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      stopLoop();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('blur', resetPointer);
      document.documentElement.removeEventListener('pointerleave', resetPointer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      window.removeEventListener('resize', refreshLayout);
      if (motionQuery) motionQuery.removeEventListener('change', onMotionPreferenceChange);
      if (resizeObserver) resizeObserver.disconnect();

      scene.traverse((object: any) => {
        if (object.geometry) object.geometry.dispose();
        if (object.material) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) {
            for (const value of Object.values(material.uniforms || {})) {
              const uniformValue: any = (value as any)?.value;
              if (uniformValue && typeof uniformValue.dispose === 'function') uniformValue.dispose();
            }
            material.dispose();
          }
        }
      });
      for (const pass of composer.passes) {
        if (typeof pass.dispose === 'function') pass.dispose();
      }
      composer.dispose();
      scene.clear();
      renderer.dispose();
      if (typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss();
    },
  };

  return handle;
}
