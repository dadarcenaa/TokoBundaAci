import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Footprints, Lock } from 'lucide-react';

interface LoginViewProps {
  onLogin: (
    username: string,
    password: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export function LoginView({ onLogin }: LoginViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await onLogin(username, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
    }
  };

  return (
    <main className="login-page">
      <div className="card login-card">
        <div className="login-brand">
          <div className="brand-mark" aria-hidden="true">
            <Footprints size={26} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
              POS Bunda Aci
            </h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Login Pemilik &amp; Admin Toko Sepatu &amp; Sendal
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div className="field">
            <label htmlFor="login-username">Username (Pemilik / Admin)</label>
            <input
              id="login-username"
              name="username"
              type="text"
              required
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username pemilik atau admin"
              autoFocus
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Password</label>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                style={{ width: '100%', paddingInlineEnd: '3rem' }}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                onClick={() => setShowPassword((v) => !v)}
                style={{
                  position: 'absolute',
                  insetInlineEnd: '0.3rem',
                  minHeight: '36px',
                  paddingInline: '0.5rem',
                }}
              >
                {showPassword ? (
                  <EyeOff size={18} aria-hidden="true" />
                ) : (
                  <Eye size={18} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error ? (
            <div role="alert" className="field-error">
              {error}
            </div>
          ) : null}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            <Lock size={17} aria-hidden="true" />
            {submitting ? 'Memeriksa...' : 'Masuk ke Sistem POS'}
          </button>
        </form>

        <div
          style={{
            marginTop: '0.5rem',
            padding: '0.75rem 0.9rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-subtle)',
            border: '1px solid var(--border-color)',
            fontSize: '0.82rem',
            color: 'var(--text-secondary)',
          }}
        >
          <strong>Info Akun Awal Sistem:</strong>
          <div>
            Pemilik (Owner): <code>bundaaci</code> / <code>bundaaci123</code>
          </div>
          <div>
            Admin Toko: <code>admin</code> / <code>admin123</code>
          </div>
          <div style={{ marginTop: '0.2rem', color: 'var(--text-muted)' }}>
            Username &amp; password dapat diubah di menu <strong>Pengaturan</strong>.
          </div>
        </div>
      </div>
    </main>
  );
}
