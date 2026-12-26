import React, { useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import Toast from '../components/Toast.jsx';

export default function Requirements() {
  const [items, setItems] = useState([]);
  const [flash, setFlash] = useState(null);
  const [form, setForm] = useState({
    group_id: 'general',
    code: '',
    label: '',
    description: '',
    link_url: '',
    is_required: true,
    is_indented: false,
  });

  const load = () =>
    apiFetch('/api/admin/requirements')
      .then(setItems)
      .catch((err) => setFlash({ type: 'error', text: err.message }));

  useEffect(() => { load(); }, []);

  async function handleAdd(e) {
    e.preventDefault();
    setFlash(null);
    try {
      const res = await apiFetch('/api/admin/requirements', { method: 'POST', body: form });
      setFlash({ type: 'success', text: res.message });
      setForm({ group_id: 'general', code: '', label: '', description: '', link_url: '', is_required: true, is_indented: false });
      load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    }
  }

  async function patchItem(id, body) {
    setFlash(null);
    try {
      await apiFetch(`/api/admin/requirements/${id}`, { method: 'PATCH', body });
      load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    }
  }

  async function renameItem(item) {
    const label = window.prompt('Edit requirement label:', item.label);
    if (label === null || !label.trim()) return;
    await patchItem(item.id, { label: label.trim() });
  }

  return (
    <>
      <Toast message={flash?.text} type={flash?.type} onClose={() => setFlash(null)} />

      <div className="card">
        <div className="card-header">
          <div>
            <h2>Add New Requirement Item</h2>
            <div className="card-subtitle">Changes immediately reflect on both the Application View and Applicant Upload Portal.</div>
          </div>
        </div>
        <form onSubmit={handleAdd}>
          <div className="form-grid">
            <div className="form-group">
              <label>Checklist Group</label>
              <select value={form.group_id} onChange={(e) => setForm({ ...form, group_id: e.target.value })}>
                <option value="general">Foreign Travel Assessment Requirements</option>
                <option value="ias_submission">Documents to be Submitted to IAS</option>
              </select>
            </div>
            <div className="form-group">
              <label>Code / Letter</label>
              <input type="text" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g., j. or f." />
            </div>
            <div className="form-group full">
              <label>Requirement Label *</label>
              <input type="text" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} required />
            </div>
            <div className="form-group">
              <label>Short Description</label>
              <input type="text" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="form-group">
              <label>Reference / Form Link (optional)</label>
              <input type="text" value={form.link_url} onChange={(e) => setForm({ ...form, link_url: e.target.value })} placeholder="https://..." />
            </div>
          </div>
          <div className="action-row" style={{ marginBottom: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <input type="checkbox" checked={form.is_required} onChange={(e) => setForm({ ...form, is_required: e.target.checked })} style={{ width: 'auto' }} />
              Required for IELO completion gate
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <input type="checkbox" checked={form.is_indented} onChange={(e) => setForm({ ...form, is_indented: e.target.checked })} style={{ width: 'auto' }} />
              Indent as sub-item
            </label>
          </div>
          <button type="submit" className="btn btn-primary btn-sm">+ Add Requirement</button>
        </form>
      </div>

      <div className="card">
        <div className="card-header"><h2>Current Requirements Checklist ({items.length})</h2></div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Group</th><th>Code</th><th>Requirement</th><th>Required</th><th>Status</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} style={{ opacity: item.is_active ? 1 : 0.55 }}>
                  <td className="muted" style={{ fontSize: 11 }}>{item.group_id === 'ias_submission' ? 'IAS Submission' : 'Assessment'}</td>
                  <td><strong>{item.code || '—'}</strong></td>
                  <td>
                    <div style={item.is_indented ? { paddingLeft: 14 } : undefined}>
                      <strong>{item.label}</strong>
                      {item.link_url && <div style={{ fontSize: 11 }}><a href={item.link_url} target="_blank" rel="noreferrer">{item.link_url}</a></div>}
                    </div>
                  </td>
                  <td>
                    <button type="button" className={`badge ${item.is_required ? 'badge-amber' : 'badge-gray'}`} style={{ cursor: 'pointer', border: 'none' }} onClick={() => patchItem(item.id, { is_required: !item.is_required })}>
                      {item.is_required ? 'Required' : 'Optional'}
                    </button>
                  </td>
                  <td>
                    <span className={`badge ${item.is_active ? 'badge-green' : 'badge-red'}`}>
                      {item.is_active ? 'Active' : 'Hidden'}
                    </span>
                  </td>
                  <td>
                    <div className="action-row">
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => renameItem(item)}>Rename</button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => patchItem(item.id, { is_active: !item.is_active })}>
                        {item.is_active ? 'Hide' : 'Enable'}
                      </button>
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
