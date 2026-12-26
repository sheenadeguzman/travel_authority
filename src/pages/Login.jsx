import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch, setToken, setCachedUser, saveOfflineAuth, tryOfflineLogin } from '../api.js';

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      let data;
      if (!navigator.onLine) {
        data = await tryOfflineLogin(username, password);
      } else {
        try {
          data = await apiFetch('/api/auth/login', {
            method: 'POST',
            body: { username, password },
          });
          await saveOfflineAuth(username, password, data.token, data.user);
        } catch (onlineErr) {
          if (onlineErr instanceof TypeError || /currently offline/i.test(onlineErr.message || '')) {
            data = await tryOfflineLogin(username, password);
          } else {
            throw onlineErr;
          }
        }
      }
      setToken(data.token);
      setCachedUser(data.user);
      onLogin(data.user);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-banner">
          <div className="auth-crest">
            <img src="/bsc-logo.png" alt="Batanes State College Seal" />
          </div>
          <h1>BATANES STATE COLLEGE</h1>
          <p>Internationalization &amp; External Linkages Office</p>
        </div>

        <div className="auth-body">
          <div className="auth-heading">
            <h2>Travel Authority Portal</h2>
            <p>Sign in with your credentials to access your dashboard</p>
            <div className="auth-gold-line" />
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit} autoComplete="off">
            <div className="form-group">
              <label htmlFor="username">Username</label>
              <input
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your username"
                required
                autoFocus
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">Password</label>
              <div className="password-wrap">
                <input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  style={{ paddingRight: 40 }}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  title={showPass ? 'Hide password' : 'Show password'}
                  style={{ display: 'grid', placeItems: 'center' }}
                >
                  {showPass ? (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            <div style={{ textAlign: 'right', marginTop: -6, marginBottom: 14 }}>
              <Link to="/forgot-password" style={{ fontSize: 13, color: 'var(--primary, #6b0f1a)' }}>
                Forgot password?
              </Link>
            </div>

            <button type="submit" className="auth-submit" disabled={busy}>
              {busy ? 'Signing in...' : 'Login →'}
            </button>
          </form>

          <div style={{ borderTop: '1px solid #f1f5f9', marginTop: 20, paddingTop: 14 }}>
            <div className="auth-footer-note" style={{ marginTop: 0 }}>
              Don&apos;t have an account? <Link to="/register"><strong>Register here</strong></Link>
            </div>
            <div className="auth-footer-note" style={{ marginTop: 6 }}>
              <Link to="/portal">Applicant Tracking &amp; Upload Portal →</Link>
            </div>
            <div className="auth-footer-note" style={{ marginTop: 8 }}>
              Office of Internationalization and External Linkages &bull; BSC
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
