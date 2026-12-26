import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import Toast from '../components/Toast.jsx';

export default function Users({ currentUser }) {
  const [users, setUsers] = useState([]);
  const [flash, setFlash] = useState(null);
  const [resetMap, setResetMap] = useState({});
  const [form, setForm] = useState({ full_name: '', username: '', email: '', office: '', role: '', password: '' });

  const load = () => apiFetch('/api/users').then(setUsers).catch((e) => setFlash({ type: 'error', text: e.message }));
  useEffect(() => { load(); }, []);

  async function handleCreate(e) {
    e.preventDefault();
    setFlash(null);
    try {
      const res = await apiFetch('/api/users', { method: 'POST', body: form });
      setFlash({ type: 'success', text: res.message });
      setForm({ full_name: '', username: '', email: '', office: '', role: '', password: '' });
      load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    }
  }

  async function toggleUser(uid) {
    try {
      await apiFetch(`/api/users/${uid}/toggle`, { method: 'PATCH' });
      load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    }
  }

  async function resetPass(uid) {
    const new_password = resetMap[uid] || '';
    if (new_password.length < 6) {
      setFlash({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    try {
      await apiFetch(`/api/users/${uid}/password`, { method: 'PATCH', body: { new_password } });
      setFlash({ type: 'success', text: 'Password updated.' });
      setResetMap((m) => ({ ...m, [uid]: '' }));
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    }
  }

  return (
    <>
      <Toast message={flash?.text} type={flash?.type} onClose={() => setFlash(null)} />

      <div className="card">
        <div className="card-header">
          <div>
            <h2>Add User (Admin / Staff)</h2>
            <div className="card-subtitle">Manage Admin, Staff, and CSDB Reviewer accounts.</div>
          </div>
        </div>
        <form onSubmit={handleCreate}>
          <div className="form-grid">
            <div className="form-group"><label>Full Name *</label><input type="text" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required /></div>
            <div className="form-group"><label>Username *</label><input type="text" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required /></div>
            <div className="form-group"><label>Email</label><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="form-group"><label>Office</label><input type="text" value={form.office} onChange={(e) => setForm({ ...form, office: e.target.value })} placeholder="Enter office / department" /></div>
            <div className="form-group">
              <label>Role *</label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                required
                style={{ color: form.role ? 'var(--text)' : '#9ca3af' }}
              >
                <option value="" disabled style={{ color: '#9ca3af' }}>Select role...</option>
                <option value="staff" style={{ color: 'var(--text)' }}>Staff</option>
                <option value="csdb" style={{ color: 'var(--text)' }}>CSDB Reviewer</option>
                <option value="acad_council" style={{ color: 'var(--text)' }}>Academic Council</option>
                <option value="ias" style={{ color: 'var(--text)' }}>IAS Reviewer</option>
                <option value="bot" style={{ color: 'var(--text)' }}>BOT Reviewer</option>
                <option value="admin" style={{ color: 'var(--text)' }}>Admin</option>
              </select>
            </div>
            <div className="form-group"><label>Initial Password *</label><input type="password" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></div>
          </div>
          <button type="submit" className="btn btn-primary btn-sm">Add User</button>
        </form>
      </div>

      <div className="card">
        <div className="card-header"><h2>Existing Accounts</h2></div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Name</th><th>Username</th><th>Role</th><th>Office</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.full_name}</strong><br /><span className="muted">{u.email || '—'}</span></td>
                  <td><code>{u.username}</code></td>
                  <td><span className={`role-pill role-${u.role}`}>{u.role}</span></td>
                  <td>{u.office}</td>
                  <td><span className={`badge ${u.is_active ? 'badge-green' : 'badge-red'}`}>{u.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td>
                    <div className="action-row">
                      {u.id !== currentUser?.id && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => toggleUser(u.id)}>
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                      <input
                        type="password"
                        placeholder="New pass"
                        value={resetMap[u.id] || ''}
                        onChange={(e) => setResetMap((m) => ({ ...m, [u.id]: e.target.value }))}
                        style={{ width: 110, padding: '5px 8px' }}
                      />
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => resetPass(u.id)}>Reset</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
