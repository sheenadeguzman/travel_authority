import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api.js';

export default function ForgotPassword() {
  const [step, setStep] = useState(1); // 1 = request OTP, 2 = enter OTP + new password, 3 = done
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function handleRequestOtp(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: { identifier: identifier.trim() },
      });
      setInfo(res.message);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: {
          identifier: identifier.trim(),
          otp: otp.trim(),
          new_password: newPassword,
        },
      });
      setInfo(res.message);
      setStep(3);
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
            <h2>Reset Password</h2>
            <p>
              {step === 1 && 'Enter your username or registered email to receive a 6-digit OTP'}
              {step === 2 && 'Enter the 6-digit code sent to your email and your new password'}
              {step === 3 && 'Your password has been updated'}
            </p>
            <div className="auth-gold-line" />
          </div>

          {error && <div className="alert alert-error">{error}</div>}
          {info && <div className="alert alert-success">{info}</div>}

          {step === 1 && (
            <form onSubmit={handleRequestOtp}>
              <div className="form-group">
                <label htmlFor="identifier">Username or Email</label>
                <input
                  id="identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter username or registered email"
                  required
                  autoFocus
                />
              </div>

              <button type="submit" className="auth-submit" disabled={busy}>
                {busy ? 'Sending OTP...' : 'Send Recovery OTP →'}
              </button>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleResetPassword}>
              <div className="form-group">
                <label htmlFor="otp">6-Digit OTP Code</label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  style={{ letterSpacing: '0.25em', fontWeight: 700, textAlign: 'center', fontSize: 18 }}
                  required
                  autoFocus
                />
              </div>

              <div className="form-group">
                <label htmlFor="newPassword">New Password</label>
                <input
                  id="newPassword"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  minLength={6}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="confirmPassword">Confirm New Password</label>
                <input
                  id="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  minLength={6}
                  required
                />
              </div>

              <button type="submit" className="auth-submit" disabled={busy}>
                {busy ? 'Resetting password...' : 'Reset Password →'}
              </button>

              <div style={{ textAlign: 'center', marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={busy}
                  onClick={() => {
                    setStep(1);
                    setError('');
                    setOtp('');
                  }}
                >
                  Request a new code
                </button>
              </div>
            </form>
          )}

          {step === 3 && (
            <div style={{ textAlign: 'center', marginTop: 12 }}>
              <Link to="/login" className="auth-submit" style={{ display: 'inline-block', textDecoration: 'none', textAlign: 'center' }}>
                Back to Login →
              </Link>
            </div>
          )}

          <div style={{ borderTop: '1px solid #f1f5f9', marginTop: 20, paddingTop: 14 }}>
            <div className="auth-footer-note" style={{ marginTop: 0 }}>
              Remember your password? <Link to="/login"><strong>Back to Login</strong></Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
