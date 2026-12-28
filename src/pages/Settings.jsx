import React, { useEffect, useState } from 'react';
import { apiFetch, setToken } from '../api.js';
import Toast from '../components/Toast.jsx';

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

export default function Settings({ user, onUserUpdated }) {
  const [profile, setProfile] = useState({
    full_name: user?.full_name || '',
    username: user?.username || '',
    email: user?.email || '',
    office: user?.office || '',
  });
  const [profileFlash, setProfileFlash] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [passwords, setPasswords] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passFlash, setPassFlash] = useState(null);
  const [savingPass, setSavingPass] = useState(false);

  useEffect(() => {
    apiFetch('/api/auth/me')
      .then((d) => {
        setProfile({
          full_name: d.user.full_name || '',
          username: d.user.username || '',
          email: d.user.email || '',
          office: d.user.office || '',
        });
      })
      .catch(() => {});
  }, []);

  async function saveProfile(e) {
    e.preventDefault();
    setProfileFlash(null);
    setSavingProfile(true);
    try {
      const res = await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: profile,
      });
      if (res.token) setToken(res.token);
      if (res.user) onUserUpdated(res.user);
      setProfileFlash({ type: 'success', text: res.message || 'Account settings saved.' });
    } catch (err) {
      setProfileFlash({ type: 'error', text: err.message });
    } finally {
      setSavingProfile(false);
    }
  }

  async function savePassword(e) {
    e.preventDefault();
    setPassFlash(null);
    if (passwords.new_password.length < 6) {
      setPassFlash({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (passwords.new_password !== passwords.confirm_password) {
      setPassFlash({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    setSavingPass(true);
    try {
      const res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: {
          current_password: passwords.current_password,
          new_password: passwords.new_password,
        },
      });
      if (res.token) setToken(res.token);
      if (res.user) onUserUpdated(res.user);
      setPasswords({ current_password: '', new_password: '', confirm_password: '' });
      setPassFlash({ type: 'success', text: res.message || 'Password updated successfully.' });
    } catch (err) {
      setPassFlash({ type: 'error', text: err.message });
    } finally {
      setSavingPass(false);
    }
  }

  return (
    <div className="grid-2">
      <div className="card card-accent-top">
        <div className="card-header card-header-divided">
          <div>
            <h2>Profile &amp; Account Details</h2>
            <div className="card-subtitle">Update your name, username, email address, and office</div>
          </div>
          <span className={`role-pill role-${user?.role}`}>{user?.role}</span>
        </div>

        <Toast message={profileFlash?.text} type={profileFlash?.type} onClose={() => setProfileFlash(null)} />

        <form onSubmit={saveProfile}>
          <div className="form-group">
            <label htmlFor="s_full_name">Full Name *</label>
            <input
              id="s_full_name"
              type="text"
              value={profile.full_name}
              onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="s_username">Username *</label>
            <input
              id="s_username"
              type="text"
              value={profile.username}
              onChange={(e) => setProfile({ ...profile, username: e.target.value })}
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="s_email">Email Address</label>
            <input
              id="s_email"
              type="email"
              value={profile.email}
              onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              placeholder="name@bscbatanes.edu.ph"
            />
          </div>
          <div className="form-group">
            <label htmlFor="s_office">Office / Department</label>
            <input
              id="s_office"
              type="text"
              value={profile.office}
              onChange={(e) => setProfile({ ...profile, office: e.target.value })}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={savingProfile}>
            {savingProfile ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>

      <div className="card card-accent-top">
        <div className="card-header card-header-divided">
          <div>
            <h2>Change Password</h2>
            <div className="card-subtitle">Keep your account secure with a strong password</div>
          </div>
        </div>

        <Toast message={passFlash?.text} type={passFlash?.type} onClose={() => setPassFlash(null)} />

        <form onSubmit={savePassword} autoComplete="off">
          <div className="form-group">
            <label htmlFor="s_current_password">Current Password *</label>
            <div className="password-wrap">
              <input
                id="s_current_password"
                type={showCurrent ? 'text' : 'password'}
                value={passwords.current_password}
                onChange={(e) => setPasswords({ ...passwords, current_password: e.target.value })}
                style={{ paddingRight: 40 }}
                required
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
            <label htmlFor="s_new_password">New Password *</label>
            <div className="password-wrap">
              <input
                id="s_new_password"
                type={showNew ? 'text' : 'password'}
                value={passwords.new_password}
                onChange={(e) => setPasswords({ ...passwords, new_password: e.target.value })}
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
            <label htmlFor="s_confirm_password">Confirm New Password *</label>
            <div className="password-wrap">
              <input
                id="s_confirm_password"
                type={showConfirm ? 'text' : 'password'}
                value={passwords.confirm_password}
                onChange={(e) => setPasswords({ ...passwords, confirm_password: e.target.value })}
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
          <button type="submit" className="btn btn-primary" disabled={savingPass}>
            {savingPass ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
