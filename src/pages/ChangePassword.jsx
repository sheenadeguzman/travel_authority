import React, { useState } from 'react';
import { apiFetch, setToken } from '../api.js';

function EyeIcon({ open }) {
  return open ? (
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
  );
}

export default function ChangePassword({ user, onChanged, onLogout }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const data = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
      });
      setToken(data.token);
      onChanged(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 450 }}>
        <div className="auth-banner">
          <div className="auth-crest">
            <img src="/bsc-logo.png" alt="Batanes State College Seal" />
          </div>
          <h1>BATANES STATE COLLEGE</h1>
          <p>Account Security Setup</p>
        </div>

        <div className="auth-body">
          <div className="auth-heading">
            <h2>Change Your Password</h2>
            <p>
              Hi <strong>{user?.full_name}</strong>, please set a new password before continuing to your dashboard.
            </p>
            <div className="auth-gold-line" />
          </div>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit} autoComplete="off">
            <div className="form-group">
              <label htmlFor="current_password">Current Password *</label>
              <div className="password-wrap">
                <input
                  id="current_password"
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current / temporary password"
                  style={{ paddingRight: 40 }}
                  required
                  autoFocus
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  style={{ display: 'grid', placeItems: 'center' }}
                >
                  <EyeIcon open={showCurrent} />
                </button>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="new_password">New Password *</label>
              <div className="password-wrap">
                <input
                  id="new_password"
                  type={showNew ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  style={{ paddingRight: 40 }}
                  minLength={6}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  style={{ display: 'grid', placeItems: 'center' }}
                >
                  <EyeIcon open={showNew} />
                </button>
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="confirm_new_password">Confirm New Password *</label>
              <div className="password-wrap">
                <input
                  id="confirm_new_password"
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  style={{ paddingRight: 40 }}
                  minLength={6}
                  required
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  style={{ display: 'grid', placeItems: 'center' }}
                >
                  <EyeIcon open={showConfirm} />
                </button>
              </div>
            </div>

            <button type="submit" className="auth-submit" disabled={busy}>
              {busy ? 'Updating Password...' : 'Save Password & Continue →'}
            </button>
          </form>

          <div className="auth-footer-note">
            <button
              type="button"
              onClick={onLogout}
              style={{ border: 'none', background: 'transparent', color: 'var(--maroon)', cursor: 'pointer', fontWeight: 700, fontSize: 12 }}
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
