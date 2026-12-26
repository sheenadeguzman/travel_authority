import React, { useEffect, useMemo, useState, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch, exportCsvUrl, exportExcelUrl, exportJsonUrl } from '../api.js';
import './Applications.css';
import {
  WORKFLOW_STAGES,
  formatDate,
  stageAgeBadge,
  stageLabel,
  statusBadgeClass,
  statusLabel,
  travelCountdown,
} from '../constants.js';

export default function Applications({ user }) {
  const isIas = user?.role === 'ias';
  const isAcad = user?.role === 'acad_council';
  const isReviewer = ['csdb', 'acad_council', 'ias', 'bot'].includes(user?.role);
  const [searchParams, setSearchParams] = useSearchParams();
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [sortBy, setSortBy] = useState('');
  const exportRef = useRef(null);

  useEffect(() => {
    const close = (e) => {
      if (exportRef.current && !exportRef.current.contains(e.target)) setExportOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const q = searchParams.get('q') || '';
  const stage = searchParams.get('stage') || '';
  const status = searchParams.get('status') || '';
  const [searchInput, setSearchInput] = useState(q);

  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  // Live search-as-you-type (debounced 200ms, uses replace so Back button stays clean)
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === q) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (trimmed) next.set('q', trimmed);
      else next.delete('q');
      setSearchParams(next, { replace: true });
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput, q, searchParams, setSearchParams]);

  const queryStr = (() => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (stage) params.set('stage', stage);
    if (status) params.set('status', status);
    return params.toString();
  })();

  useEffect(() => {
    setLoading(true);
    apiFetch(`/api/applications?${queryStr}`)
      .then(setApps)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [queryStr]);

  function updateFilter(key, value) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  }

  const sortedApps = useMemo(() => {
    const list = [...apps];
    switch (sortBy) {
      case 'code_asc':
        return list.sort((a, b) => String(a.tracking_code || '').localeCompare(String(b.tracking_code || '')));
      case 'code_desc':
        return list.sort((a, b) => String(b.tracking_code || '').localeCompare(String(a.tracking_code || '')));
      case 'name_asc':
        return list.sort((a, b) => String(a.applicant_name || '').localeCompare(String(b.applicant_name || '')));
      case 'name_desc':
        return list.sort((a, b) => String(b.applicant_name || '').localeCompare(String(a.applicant_name || '')));
      case 'departure_asc':
        return list.sort((a, b) => new Date(a.start_date || 0) - new Date(b.start_date || 0));
      case 'departure_desc':
        return list.sort((a, b) => new Date(b.start_date || 0) - new Date(a.start_date || 0));
      case 'pending_desc':
        return list.sort((a, b) => Number(b.days_in_stage || 0) - Number(a.days_in_stage || 0));
      default:
        return list;
    }
  }, [apps, sortBy]);

  const hasFilters = Boolean(q || stage || status || sortBy);

  return (
    <div className="card card-accent-top">
      <div className="card-header card-header-divided">
        <div>
          <h2>Foreign Travel Applications</h2>
          <div className="card-subtitle">
            {loading ? 'Loading records...' : `${apps.length} record${apps.length === 1 ? '' : 's'} shown`}
          </div>
        </div>
        <div className="action-row no-print">
          <div className="notif-wrap" ref={exportRef}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setExportOpen((v) => !v)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              Export ▾
            </button>
            {exportOpen && (
              <div className="notif-menu" style={{ width: 215 }}>
                <div className="notif-menu-head">Export Format</div>
                <a href={exportExcelUrl(queryStr)} className="notif-item" onClick={() => setExportOpen(false)}>
                  <span>Excel Spreadsheet</span>
                  <span className="badge badge-green">.xls</span>
                </a>
                <a href={exportCsvUrl(queryStr)} className="notif-item" onClick={() => setExportOpen(false)}>
                  <span>CSV File</span>
                  <span className="badge badge-blue">.csv</span>
                </a>
                <a href={exportJsonUrl(queryStr)} className="notif-item" onClick={() => setExportOpen(false)}>
                  <span>JSON Data</span>
                  <span className="badge badge-indigo">.json</span>
                </a>
                <button
                  type="button"
                  className="notif-item"
                  style={{ width: '100%', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }}
                  onClick={() => {
                    setExportOpen(false);
                    window.print();
                  }}
                >
                  <span>Print / Save as PDF</span>
                  <span className="badge badge-red">.pdf</span>
                </button>
              </div>
            )}
          </div>
          {!isReviewer && (
            <Link
              to="/applications/new"
              className="btn btn-primary btn-sm icon-add-btn"
              title="New Application"
              aria-label="New Application"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span className="icon-add-label">New Application</span>
            </Link>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {/* Stage Quick-Filter Pills (CareerPath style) */}
      <div className="stage-pills">
        <button
          type="button"
          className={`stage-pill ${!stage ? 'active' : ''}`}
          onClick={() => {
            const next = new URLSearchParams(searchParams);
            next.delete('stage');
            setSearchParams(next);
          }}
        >
          All Stages
        </button>
        {WORKFLOW_STAGES.filter((s) => s.key !== 'applicant').map((s) => (
          <button
            key={s.key}
            type="button"
            className={`stage-pill ${stage === s.key ? 'active' : ''}`}
            onClick={() => updateFilter('stage', stage === s.key ? '' : s.key)}
          >
            {s.key === 'parallel_review' ? 'Academic Council & IAS' : s.label}
          </button>
        ))}
      </div>

      {/* Clean Search & Status Toolbar */}
      <form
        className="apps-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          updateFilter('q', searchInput.trim());
        }}
      >
        <div className="search-field">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search tracking no., applicant, department, or destination..."
          />
        </div>
        <select value={status} onChange={(e) => updateFilter('status', e.target.value)}>
          <option value="">All Statuses</option>
          <option value="in_progress">In Progress</option>
          <option value="for_requirements">For Requirements</option>
          <option value="for_verification">For Verification</option>
          <option value="ready_to_forward">Ready to Forward</option>
          <option value="for_revision">For Revision</option>
          <option value="disapproved">Disapproved</option>
          <option value="completed">Completed</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          aria-label="Sort applications"
          style={{ color: sortBy ? 'var(--text)' : '#9ca3af' }}
        >
          <option value="" style={{ color: '#9ca3af' }}>Sort by</option>
          <option value="latest" style={{ color: 'var(--text)' }}>Latest</option>
          <option value="code_asc" style={{ color: 'var(--text)' }}>Tracking No. (A–Z)</option>
          <option value="code_desc" style={{ color: 'var(--text)' }}>Tracking No. (Z–A)</option>
          <option value="name_asc" style={{ color: 'var(--text)' }}>Name (A–Z)</option>
          <option value="name_desc" style={{ color: 'var(--text)' }}>Name (Z–A)</option>
          <option value="departure_asc" style={{ color: 'var(--text)' }}>Departure (Soonest)</option>
          <option value="departure_desc" style={{ color: 'var(--text)' }}>Departure (Latest)</option>
          <option value="pending_desc" style={{ color: 'var(--text)' }}>Longest Pending</option>
        </select>
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          title="Search"
          aria-label="Search"
          style={{ width: 38, padding: 0 }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </button>
        {hasFilters && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setSearchInput('');
              setSortBy('');
              setSearchParams({});
            }}
          >
            Reset
          </button>
        )}
      </form>

      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton" style={{ height: 58, borderRadius: 10 }} />
          ))}
        </div>
      ) : apps.length === 0 ? (
        <div className="empty-state">
          No applications match your current filters.
          {hasFilters && (
            <div style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setSearchInput(''); setSearchParams({}); }}>
                Clear Filters
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="table-shell">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Tracking No.</th>
                  <th>Applicant</th>
                  <th>Destination &amp; Travel Dates</th>
                  <th>Current Stage &amp; Duration</th>
                  <th className="col-center">{isIas ? 'IAS Status' : isAcad ? 'Academic Council Status' : 'Academic Council & IAS'}</th>
                  <th className="col-center">Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {sortedApps.map((app) => {
                  const age = stageAgeBadge(app.days_in_stage, app.current_stage, app.overall_status);
                  const countdown = travelCountdown(app.start_date, app.current_stage);
                  return (
                    <tr key={app.id}>
                      <td>
                        <Link to={`/applications/${app.id}`} className="tracking-chip">
                          {app.tracking_code}
                        </Link>
                      </td>
                      <td>
                        <div className="applicant-cell">
                          <div>
                            <strong>{app.applicant_name}</strong>
                            <span className="muted">{app.department}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="dest-cell">
                          <strong>{app.destination}</strong>
                          <span className="muted">{formatDate(app.start_date)} – {formatDate(app.end_date)}</span>
                          {countdown && <div><span className={`badge ${countdown.className}`}>{countdown.label}</span></div>}
                        </div>
                      </td>
                      <td>
                        <div className="stack-cell">
                          <span className="stage-dot-label">
                            <span className={`stage-dot ${app.current_stage === 'completed' ? 'is-done' : ''}`} />
                            {stageLabel(app.current_stage)}
                          </span>
                          {age && <span className={`badge ${age.className}`}>{age.label}</span>}
                        </div>
                      </td>
                      <td className="col-center">
                        {isIas ? (
                          app.ias_status === 'not_sent' ? (
                            <span className="muted">—</span>
                          ) : (
                            <span className={`badge ${statusBadgeClass(app.ias_status)}`}>IAS: {statusLabel(app.ias_status)}</span>
                          )
                        ) : isAcad ? (
                          app.acad_council_status === 'not_sent' ? (
                            <span className="muted">—</span>
                          ) : (
                            <span className={`badge ${statusBadgeClass(app.acad_council_status)}`}>Acad. Council: {statusLabel(app.acad_council_status)}</span>
                          )
                        ) : app.acad_council_status === 'not_sent' && app.ias_status === 'not_sent' ? (
                          <span className="muted">—</span>
                        ) : (
                          <div className="stack-cell">
                            <span className={`badge ${statusBadgeClass(app.acad_council_status)}`}>Acad. Council: {statusLabel(app.acad_council_status)}</span>
                            <span className={`badge ${statusBadgeClass(app.ias_status)}`}>IAS: {statusLabel(app.ias_status)}</span>
                          </div>
                        )}
                      </td>
                      <td className="col-center">
                        <span className={`badge ${statusBadgeClass(app.overall_status)}`}>{statusLabel(app.overall_status)}</span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <Link
                          to={`/applications/${app.id}`}
                          className="btn btn-outline btn-sm row-open-btn"
                          title="View application"
                          aria-label="View application"
                          style={{ padding: '6px 9px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
