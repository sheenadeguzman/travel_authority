import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch, setToken } from '../api.js';

export default function Register({ onLogin }) {
  const [form, setForm] = useState({
    full_name: '',
    username: '',
    email: '',
    office: '',
    password: '',
    confirm_password: '',
  });
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirm_password) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const data = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: {
          full_name: form.full_name,
          username: form.username,
          email: form.email,
          office: form.office,
          password: form.password,
        },
      });
      setToken(data.token);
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
      <div className="auth-card" style={{ maxWidth: 460 }}>
        <div className="auth-banner">
          <div className="auth-crest">
            <img src="/bsc-logo.png" alt="Batanes State College Seal" />
          </div>
          <h1>BATANES STATE COLLEGE</h1>
          <p>Internationalization &amp; External Linkages</p>
        </div>

        <div className="auth-body">
          <div className="auth-heading">
            <h2>Create Staff Account</h2>
            <p>Register to access the Travel Authority dashboard</p>
            <div className="auth-gold-line" />
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit} autoComplete="off">
            <div className="form-group">
              <label htmlFor="full_name">Full Name *</label>
              <input id="full_name" type="text" value={form.full_name} onChange={set('full_name')} placeholder="Enter your full name" required autoFocus />
            </div>

            <div className="form-grid">
              <div className="form-group">
                <label htmlFor="reg_username">Username *</label>
                <input id="reg_username" type="text" value={form.username} onChange={set('username')} placeholder="e.g., j.delacruz" required />
              </div>
              <div className="form-group">
                <label htmlFor="office">Office</label>
                <input id="office" type="text" value={form.office} onChange={set('office')} placeholder="Enter office / department" />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="email">Email Address</label>
              <input id="email" type="email" value={form.email} onChange={set('email')} placeholder="name@bsc.edu.ph" />
            </div>

            <div className="form-group">
              <label htmlFor="reg_password">Password *</label>
              <div className="password-wrap">
                <input
                  id="reg_password"
                  type={showPass ? 'text' : 'password'}
                  value={form.password}
                  onChange={set('password')}
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  style={{ paddingRight: 40 }}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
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

            <div className="form-group">
              <label htmlFor="confirm_password">Confirm Password *</label>
              <input
                id="confirm_password"
                type={showPass ? 'text' : 'password'}
                value={form.confirm_password}
                onChange={set('confirm_password')}
                placeholder="Re-enter password"
                minLength={6}
                required
              />
            </div>

            <button type="submit" className="auth-submit" disabled={busy}>
              {busy ? 'Creating Account...' : 'Create Account →'}
            </button>
          </form>

          <div className="auth-footer-note">
            Already have an account? <Link to="/login"><strong>Sign in here</strong></Link>
          </div>
          <div className="auth-footer-note" style={{ marginTop: 6 }}>
            Office of Internationalization and External Linkages &bull; BSC
          </div>
        </div>
      </div>
    </div>
  );
}
