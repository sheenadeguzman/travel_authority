import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api.js';
import { formatDateTime, stageLabel } from '../constants.js';

export default function Logs() {
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/api/logs')
      .then(setLogs)
      .catch((err) => setError(err.message));
  }, []);

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2>System &amp; Workflow Audit Logs</h2>
          <div className="card-subtitle">Latest 150 actions across applications, uploads, and approvals</div>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {logs.length === 0 ? (
        <div className="empty-state">No activity logs yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Date / Time</th><th>Application</th><th>Stage</th><th>Action</th><th>Actor</th><th>Remarks</th></tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>{formatDateTime(log.created_at)}</td>
                  <td>
                    {log.application_id && log.tracking_code ? (
                      <Link to={`/applications/${log.application_id}`}><strong>{log.tracking_code}</strong></Link>
                    ) : <span className="muted">—</span>}
                  </td>
                  <td><span className="badge badge-gray">{stageLabel(log.stage)}</span></td>
                  <td><strong>{log.action}</strong></td>
                  <td>{log.actor_name}</td>
                  <td className="muted">{log.remarks || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
