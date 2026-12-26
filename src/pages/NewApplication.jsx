import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api.js';

export default function NewApplication() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    applicant_name: '',
    applicant_email: '',
    department: '',
    position: '',
    destination: '',
    event_title: '',
    start_date: '',
    end_date: '',
    estimated_budget: '0',
    funding_source: '',
    initial_stage: 'loi',
    letter_received_at: '',
    purpose: '',
  });

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch('/api/applications', {
        method: 'POST',
        body: form,
      });
      navigate(`/applications/${res.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2>Encode Foreign Travel Assessment Application</h2>
          <div className="card-subtitle">Generates a unique Tracking No. for the applicant to upload their requirements.</div>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <div className="form-group">
            <label>Applicant Full Name *</label>
            <input type="text" value={form.applicant_name} onChange={set('applicant_name')} required />
          </div>
          <div className="form-group">
            <label>Applicant Email *</label>
            <input type="email" value={form.applicant_email} onChange={set('applicant_email')} required />
          </div>
          <div className="form-group">
            <label>Department / Office (BSC) *</label>
            <input
              type="text"
              value={form.department}
              onChange={set('department')}
              placeholder="Enter department or office"
              required
            />
          </div>
          <div className="form-group">
            <label>Position / Rank</label>
            <input type="text" value={form.position} onChange={set('position')} placeholder="e.g., Associate Professor" />
          </div>
          <div className="form-group">
            <label>Destination (City, Country) *</label>
            <input type="text" value={form.destination} onChange={set('destination')} placeholder="e.g., Tokyo, Japan" required />
          </div>
          <div className="form-group">
            <label>Conference / Event Title *</label>
            <input type="text" value={form.event_title} onChange={set('event_title')} required />
          </div>
          <div className="form-group">
            <label> Date of Departure *</label>
            <input type="date" value={form.start_date} onChange={set('start_date')} required />
          </div>
          <div className="form-group">
            <label>Date of Return *</label>
            <input type="date" value={form.end_date} onChange={set('end_date')} required />
          </div>
          <div className="form-group">
            <label>Estimated Budget (PHP)</label>
            <input type="number" step="0.01" min="0" value={form.estimated_budget} onChange={set('estimated_budget')} />
          </div>
          <div className="form-group">
            <label>Funding Source</label>
            <input type="text" value={form.funding_source} onChange={set('funding_source')} placeholder="e.g., University Research Fund" />
          </div>
          <div className="form-group">
            <label>Initial Stage</label>
            <select value={form.initial_stage} onChange={set('initial_stage')}>
              <option value="loi">LOI Review (Letter of Intent received)</option>
              <option value="applicant">Applicant Intake (Pending LOI)</option>
            </select>
          </div>
          <div className="form-group">
            <label>Date &amp; Time Letter Received</label>
            <input type="datetime-local" value={form.letter_received_at} onChange={set('letter_received_at')} />
            <span className="form-hint">Leave blank to automatically record the current date and time.</span>
          </div>
          <div className="form-group full">
            <label>Purpose of Foreign Travel *</label>
            <textarea value={form.purpose} onChange={set('purpose')} required />
          </div>
        </div>

        <div className="action-row">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Creating...' : 'Create Application'}
          </button>
          <Link to="/applications" className="btn btn-outline">Cancel</Link>
        </div>
      </form>
    </div>
  );
}
