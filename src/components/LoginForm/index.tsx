import React, {useEffect, useRef, useState} from 'react';

import styles from './styles.module.css';
import type {ColdUniverseHandle} from './ColdUniverseScene';

export type LoginResult = void | (() => void);

interface LoginFormProps {
  title: string;
  hint?: string;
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

export default function LoginForm({
  title,
  hint = '冰冷宇宙',
  submitLabel = '进入',
  onSubmit,
}: LoginFormProps): React.ReactNode {
  const [key, setKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneFailed, setSceneFailed] = useState(false);
  const [compact, setCompact] = useState(false);
  const [compactReady, setCompactReady] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  const wrapRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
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
          obstacle: columnRef.current,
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
      }
    } finally {
      submittingRef.current = false;
      if (aliveRef.current) {
        setLoading(false);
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
    setCapsLock(false);
  };

  const syncCapsLock = (event: React.KeyboardEvent<HTMLDivElement>) => {
    setCapsLock(event.getModifierState('CapsLock'));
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

      <div ref={columnRef} className={styles.login}>
        <header className={styles.head}>
          <h1 className={styles.title}>访问密钥</h1>
          {hint ? <p className={styles.hint}>{hint}</p> : null}
          <p className={styles.quote}>在沉默的宇宙里，追问是我们留下的回声。</p>
        </header>

        <form className={styles.form} onSubmit={submit} noValidate aria-label={title}>
          <div className={styles.fieldWrap}>
            <div
              className={`${styles.field} ${error ? styles.fieldError : ''}`}
              onFocus={onFieldFocus}
              onBlur={onFieldBlur}
              onKeyDown={syncCapsLock}
              onKeyUp={syncCapsLock}>
              <input
                ref={inputRef}
                id="login-access-key"
                className={styles.input}
                aria-label="访问密钥"
                type={visible ? 'text' : 'password'}
                value={key}
                onChange={(event) => {
                  setKey(event.target.value);
                  if (error) setError(null);
                }}
                aria-invalid={!!error}
                aria-describedby={
                  error ? 'login-form-error' : capsLock ? 'login-form-capslock' : undefined
                }
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
              />
              <button
                type="button"
                className={styles.reveal}
                aria-label={visible ? '隐藏密钥' : '显示密钥'}
                aria-pressed={visible}
                title={visible ? '隐藏密钥' : '显示密钥'}
                onClick={() => setVisible((value) => !value)}
                onMouseDown={(event) => event.preventDefault()}>
                {visible ? '隐藏' : '显示'}
              </button>
            </div>
            <div className={styles.statusSlot} aria-live="polite" aria-atomic="true">
              {error ? (
                <p id="login-form-error" role="alert" className={styles.error}>
                  {error}
                </p>
              ) : capsLock ? (
                <p id="login-form-capslock" className={styles.capsLock}>
                  大写锁定已开启
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="submit"
            className={styles.submit}
            disabled={loading || !key.trim()}
            aria-busy={loading}>
            {loading ? '验证中' : submitLabel}
          </button>
        </form>
      </div>
    </div>
  );
}

function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message.trim() : '';
  if (!msg || /401|unauthori[sz]ed|invalid|forbidden/i.test(msg)) return '密钥不正确';
  return msg;
}
