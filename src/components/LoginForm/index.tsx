import React, {useEffect, useRef, useState} from 'react';

import styles from './styles.module.css';
import type {ColdUniverseHandle} from './ColdUniverseScene';

export type LoginResult = void | (() => void);

interface LoginFormProps {
  title: string;
  hint?: string;
  placeholder?: string;
  submitLabel?: string;
  onSubmit: (key: string) => Promise<LoginResult>;
}

function isCompactLayout(width: number, height: number): boolean {
  return width < 1280 || width / Math.max(1, height) < 1.4;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return reduced;
}

function EyeIcon(): React.ReactNode {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  );
}

function EyeOffIcon(): React.ReactNode {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 4l16 16" />
      <path d="M9.9 5.7A10.7 10.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a18.6 18.6 0 0 1-2.4 3.3" />
      <path d="M6.1 7.4C3.9 9 2.5 12 2.5 12S6 18.5 12 18.5c1.3 0 2.5-.3 3.5-.7" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

export default function LoginForm({
  title,
  hint = '输入访问密钥以继续',
  placeholder = '输入访问密钥',
  submitLabel = '进入',
  onSubmit,
}: LoginFormProps): React.ReactNode {
  const [key, setKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [entering, setEntering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [compact, setCompact] = useState(false);
  const [compactReady, setCompactReady] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  const wrapRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sceneRef = useRef<ColdUniverseHandle | null>(null);
  const aliveRef = useRef(true);
  const focusedRef = useRef(false);
  const submittingRef = useRef(false);
  const didAutoFocusRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const measure = () => {
      const rect = wrap.getBoundingClientRect();
      setCompact(isCompactLayout(rect.width, rect.height));
      setCompactReady(true);
    };
    measure();
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(wrap);
    return () => {
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!compactReady || compact || didAutoFocusRef.current) return;
    didAutoFocusRef.current = true;
    inputRef.current?.focus();
  }, [compactReady, compact]);

  useEffect(() => {
    if (!compactReady) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let cancelled = false;
    let handle: ColdUniverseHandle | null = null;

    const start = async (): Promise<void> => {
      try {
        const module = await import('./ColdUniverseScene');
        if (cancelled) return;
        handle = module.mount(canvas, {
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          obstacle: cardRef.current,
          onReady: () => {
            if (!cancelled) setSceneReady(true);
          },
          onUnavailable: () => {
            if (cancelled) return;
            setSceneReady(false);
            setSceneFailed(true);
            handle?.dispose();
            handle = null;
            sceneRef.current = null;
          },
        });
        if (cancelled) {
          handle.dispose();
          handle = null;
          return;
        }
        sceneRef.current = handle;
        if (focusedRef.current) handle.setFocus(true);
      } catch (error) {
        console.error('[ColdUniverse] scene unavailable', error);
        if (!cancelled) {
          setSceneReady(false);
          setSceneFailed(true);
        }
      }
    };

    // Let the form paint and become usable before pulling the WebGL chunk.
    const raf = window.requestAnimationFrame(() => {
      void start();
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
      if (handle) {
        handle.dispose();
        handle = null;
      }
      sceneRef.current = null;
    };
  }, [compactReady]);

  useEffect(() => {
    sceneRef.current?.refreshLayout();
  }, [compact]);

  const triggerShake = () => {
    if (reducedMotion) return;
    const card = cardRef.current;
    if (!card) return;
    card.classList.remove(styles.loginShake);
    // Force a reflow so a second error restarts the animation.
    void card.offsetWidth;
    card.classList.add(styles.loginShake);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || loading || !key.trim()) return;
    submittingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const commit = await onSubmit(key);
      if (typeof commit === 'function') {
        if (reducedMotion) {
          commit();
        } else {
          setEntering(true);
          sceneRef.current?.enterSuccess();
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, 900);
          });
          commit();
        }
      }
      if (aliveRef.current) setKey('');
    } catch (err) {
      if (aliveRef.current) {
        setError(friendlyError(err));
        triggerShake();
      }
    } finally {
      submittingRef.current = false;
      if (aliveRef.current) {
        setLoading(false);
        setEntering(false);
      }
    }
  };

  const onFieldFocus = () => {
    focusedRef.current = true;
    sceneRef.current?.setFocus(true);
  };

  const onFieldBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    focusedRef.current = false;
    sceneRef.current?.setFocus(false);
  };

  return (
    <div
      ref={wrapRef}
      className={`${styles.loginWrap} ${compact ? styles.loginWrapCompact : ''} ${sceneFailed ? styles.loginWrapFallback : ''}`}>
      <canvas
        ref={canvasRef}
        className={`${styles.sceneCanvas} ${sceneReady && !sceneFailed ? styles.sceneCanvasReady : ''}`}
        aria-hidden="true"
      />
      <div className={styles.vignette} aria-hidden="true" />
      <div className={styles.grain} aria-hidden="true" />

      <div className={styles.login}>
        <div
          ref={cardRef}
          className={styles.card}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) {
              event.currentTarget.classList.remove(styles.loginShake);
            }
          }}>
          <header className={styles.head}>
            <div className={styles.eyebrow}>
              <span className={styles.eyebrowLine} aria-hidden="true" />
              <span>{title}</span>
              <span className={styles.eyebrowSep} aria-hidden="true">/</span>
              <span>DEEP SPACE ACCESS</span>
            </div>
            <h1 className={styles.title}>冰冷宇宙</h1>
            {hint ? <p className={styles.hint}>{hint}</p> : null}
          </header>

          <form className={styles.form} onSubmit={submit} noValidate>
            <div className={styles.labelRow}>
              <label className={styles.label} htmlFor="login-access-key">访问密钥</label>
              <span className={styles.enterHint} aria-hidden="true">回车提交</span>
            </div>
            <div
              className={`${styles.field} ${error ? styles.fieldError : ''}`}
              onFocus={onFieldFocus}
              onBlur={onFieldBlur}>
              <input
                ref={inputRef}
                id="login-access-key"
                className={styles.input}
                type={visible ? 'text' : 'password'}
                value={key}
                onChange={(event) => {
                  setKey(event.target.value);
                  if (error) setError(null);
                }}
                placeholder={placeholder}
                aria-label={placeholder}
                aria-invalid={!!error}
                aria-describedby={error ? 'login-form-error' : undefined}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
              />
              <button
                type="button"
                className={styles.eye}
                aria-label={visible ? '隐藏密钥' : '显示密钥'}
                aria-pressed={visible}
                title={visible ? '隐藏密钥' : '显示密钥'}
                onClick={() => setVisible((value) => !value)}
                onMouseDown={(event) => event.preventDefault()}>
                {visible ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
            <button
              type="submit"
              className={styles.submit}
              disabled={loading || !key.trim()}
              aria-busy={loading}>
              {loading ? <span className={styles.spinner} aria-hidden="true" /> : null}
              <span>{loading ? (entering ? '正在进入' : '正在验证') : submitLabel}</span>
              {!loading ? <span className={styles.submitArrow} aria-hidden="true">→</span> : null}
            </button>
            <div className={styles.errorSlot} aria-live="assertive">
              {error ? (
                <p id="login-form-error" role="alert" className={styles.error}>
                  {error}
                </p>
              ) : null}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message.trim() : '';
  if (!msg || /401|unauthori[sz]ed|invalid|forbidden/i.test(msg)) return '密钥不正确，请再试一次';
  return msg;
}
