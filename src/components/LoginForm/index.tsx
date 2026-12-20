import React, {useEffect, useRef, useState} from 'react';

import styles from './styles.module.css';
import backgroundImage from '../../../static/img/login/ice-planet.webp';

interface LoginFormProps {
  title: string;
  hint?: string;
  submitLabel?: string;
  onSubmit: (key: string) => Promise<void>;
}

function prefersAutoFocus(): boolean {
  if (typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(min-width: 1280px) and (min-aspect-ratio: 7/5)').matches;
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

  const inputRef = useRef<HTMLInputElement>(null);
  const aliveRef = useRef(true);
  const submittingRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    if (prefersAutoFocus()) inputRef.current?.focus();
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || loading || !key.trim()) return;
    submittingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      await onSubmit(key);
      if (aliveRef.current) setKey('');
    } catch (err) {
      if (aliveRef.current) setError(friendlyError(err));
    } finally {
      submittingRef.current = false;
      if (aliveRef.current) setLoading(false);
    }
  };

  const syncCapsLock = (event: React.KeyboardEvent<HTMLDivElement>) => {
    setCapsLock(event.getModifierState('CapsLock'));
  };

  return (
    <div className={styles.loginWrap}>
      <img
        className={styles.backdrop}
        src={backgroundImage}
        alt=""
        aria-hidden="true"
        draggable={false}
        fetchPriority="high"
      />
      <div className={styles.vignette} aria-hidden="true" />

      <div className={styles.login}>
        <header className={styles.head}>
          <h1 className={styles.title}>访问密钥</h1>
          {hint ? <p className={styles.hint}>{hint}</p> : null}
          <p className={styles.quote}>在沉默的宇宙里，追问是我们留下的回声。</p>
        </header>

        <form className={styles.form} onSubmit={submit} noValidate aria-label={title}>
          <div className={styles.fieldWrap}>
            <div
              className={`${styles.field} ${error ? styles.fieldError : ''}`}
              onBlur={() => setCapsLock(false)}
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
