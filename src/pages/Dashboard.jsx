import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api.js';
import { OverviewFlowchart } from '../components/Flowchart.jsx';
import { stageAgeBadge, stageLabel, statusBadgeClass, statusLabel, travelCountdown } from '../constants.js';

export default function Dashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/api/dashboard')
      .then(setData)
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) {
    return (
      <>
        <div className="skeleton" style={{ height: 112, borderRadius: 16, marginBottom: 18 }} />
        <div className="kpi-grid">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="kpi-card">
              <div style={{ flex: 1 }}>
                <div className="skeleton" style={{ width: '58%', height: 11, marginBottom: 10 }} />
                <div className="skeleton" style={{ width: '36%', height: 28, marginBottom: 8 }} />
                <div className="skeleton" style={{ width: '74%', height: 10 }} />
              </div>
              <div className="skeleton" style={{ width: 44, height: 44, borderRadius: 10 }} />
            </div>
          ))}
        </div>
        <div className="card">
          <div className="skeleton" style={{ width: '32%', height: 18, marginBottom: 18 }} />
          <div className="skeleton" style={{ width: '100%', height: 140 }} />
        </div>
      </>
    );
  }

  // Focused Dashboard for office reviewer roles (CSDB, Academic Council, IAS, BOT)
  if (data.mode === 'reviewer' || data.mode === 'csdb') {
    const officeShort = data.officeShort || 'CSDB';
    const officeTitle = data.officeTitle || 'CSDB Review Dashboard';
    const endorsedNote = data.endorsedNote || 'Endorsed to IELO';
    const closedNote = data.closedNote || `Closed at ${officeShort}`;
    const reviewStage = data.stage || 'csdb';
    return (
      <div className="dash-fixed-layout">
        <section className="exec-hero">
          <div className="exec-hero-left">
            <span className="exec-eyebrow">Batanes State College &bull; {officeShort}</span>
            <h2>{officeTitle}</h2>
          </div>
          <div className="exec-date-pill">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span>
              {new Date().toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
              })}
            </span>
          </div>
        </section>

        <div className="dash-scroll-body">
          <div className="kpi-grid kpi-grid-4">
            <Link to="/applications" className="kpi-card is-highlight">
              <div className="kpi-top">
                <span className="kpi-label">Pending {officeShort} Review</span>
                <div className="kpi-icon-box">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
                </div>
              </div>
              <div className="kpi-value">{data.pendingCount}</div>
              <div className="kpi-note">Awaiting your decision</div>
            </Link>
            <div className="kpi-card is-success">
              <div className="kpi-top">
                <span className="kpi-label">Approved by {officeShort}</span>
                <div className="kpi-icon-box is-green">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
                </div>
              </div>
              <div className="kpi-value">{data.approvedCount}</div>
              <div className="kpi-note">{endorsedNote}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span className="kpi-label">Returned for Revision</span>
                <div className="kpi-icon-box">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 14 4 9 9 4" /><path d="M20 20v-7a4 4 0 0 0-4-4H4" /></svg>
                </div>
              </div>
              <div className="kpi-value">{data.returnedCount}</div>
              <div className="kpi-note">Needs applicant update</div>
            </div>
            <div className={`kpi-card ${data.disapprovedCount > 0 ? 'is-danger' : ''}`}>
              <div className="kpi-top">
                <span className="kpi-label">Disapproved</span>
                <div className="kpi-icon-box">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><line x1="15" y1="9" x2="9" y2="15" /><line x1="9" y1="9" x2="15" y2="15" /></svg>
                </div>
              </div>
              <div className="kpi-value">{data.disapprovedCount}</div>
              <div className="kpi-note">{closedNote}</div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card card-accent-top">
              <div className="card-header card-header-divided">
                <div>
                  <h2>Pending {officeShort} Queue</h2>
                  <div className="card-subtitle">Applications waiting for {officeShort} approval, return, or disapproval</div>
                </div>
              </div>
              {data.queue.length === 0 ? (
                <div className="empty-state">All caught up! No applications pending {officeShort} review.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Tracking No.</th>
                        <th>Applicant</th>
                        <th>Destination</th>
                        <th>Duration</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.queue.map((item) => {
                        const age = stageAgeBadge(item.days_in_stage, reviewStage, item.overall_status);
                        return (
                          <tr key={item.id}>
                            <td><Link to={`/applications/${item.id}`}><strong>{item.tracking_code}</strong></Link></td>
                            <td>
                              <strong>{item.applicant_name}</strong><br />
                              <span className="muted">{item.department}</span>
                            </td>
                            <td>{item.destination}</td>
                            <td>{age && <span className={`badge ${age.className}`}>{age.label}</span>}</td>
                            <td><Link to={`/applications/${item.id}`} className="btn btn-primary btn-sm">Review</Link></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-header card-header-divided">
                <div>
                  <h2>Recently Reviewed</h2>
                  <div className="card-subtitle">Latest {officeShort} decisions recorded</div>
                </div>
              </div>
              {data.recentReviewed.length === 0 ? (
                <div className="empty-state">No {officeShort} decisions recorded yet.</div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Tracking No.</th>
                        <th>Applicant</th>
                        <th>Decision</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recentReviewed.map((item) => {
                        const revStatus = item.review_status || item.csdb_status;
                        return (
                          <tr key={item.id}>
                            <td><strong>{item.tracking_code}</strong></td>
                            <td>
                              {item.applicant_name}<br />
                              <span className="muted">{item.destination}</span>
                            </td>
                            <td><span className={`badge ${statusBadgeClass(revStatus)}`}>{statusLabel(revStatus)}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const sc = data.stageCounts || {};

  return (
    <div className="dash-fixed-layout">
      {/* Executive Welcome Banner — truly stationary */}
      <section className="exec-hero">
        <div className="exec-hero-left">
          <span className="exec-eyebrow">Batanes State College &bull; IELO</span>
          <h2>Foreign Travel Authority Assessment</h2>
        </div>
        <div className="exec-hero-actions">
          <Link to="/applications/new" className="btn exec-btn-gold">+ New Application</Link>
        </div>
      </section>

      <div className="dash-scroll-body">
      {/* KPI Metrics Row */}
      <div className="kpi-grid kpi-grid-5">
        <Link to="/applications" className="kpi-card is-highlight">
          <div className="kpi-top">
            <span className="kpi-label">Total Applications</span>
            <div className="kpi-icon-box">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
            </div>
          </div>
          <div className="kpi-value">{data.total}</div>
          <div className="kpi-note">All travel requests</div>
        </Link>
        <Link to="/applications?stage=csdb" className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">LOI &amp; CSDB</span>
            <div className="kpi-icon-box">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><polyline points="9 12 11 14 15 10" /></svg>
            </div>
          </div>
          <div className="kpi-value">{(sc.applicant || 0) + (sc.loi || 0) + (sc.csdb || 0)}</div>
          <div className="kpi-note">Steps 1–3 review</div>
        </Link>
        <Link to="/applications?stage=ielo" className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">IELO Requirements</span>
            <div className="kpi-icon-box">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
            </div>
          </div>
          <div className="kpi-value">{sc.ielo || 0}</div>
          <div className="kpi-note">Pending uploads</div>
        </Link>
        <Link to="/applications?stage=parallel_review" className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Acad. Council &amp; IAS</span>
            <div className="kpi-icon-box">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /></svg>
            </div>
          </div>
          <div className="kpi-value">{sc.parallel_review || 0}</div>
          <div className="kpi-note">{data.acadPending} Acad. &bull; {data.iasPending} IAS pending</div>
        </Link>
        <Link to="/applications?stage=completed" className="kpi-card is-success">
          <div className="kpi-top">
            <span className="kpi-label">Completed</span>
            <div className="kpi-icon-box is-green">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>
            </div>
          </div>
          <div className="kpi-value">{sc.completed || 0}</div>
          <div className="kpi-note">Cleared for travel</div>
        </Link>
      </div>

      {/* Compact Requirements Status Monitor Bar */}
      <div
        className="card"
        style={{
          padding: '10px 16px',
          marginBottom: 18,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--navy)', letterSpacing: '.01em' }}>
          Requirements Status Monitor
        </div>
        <div className="action-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Link to="/applications?status=for_requirements" className="badge badge-amber" style={{ textDecoration: 'none', padding: '5px 11px' }}>
            For Requirements: <strong>{data.statusCounts?.for_requirements || 0}</strong>
          </Link>
          <Link to="/applications?status=for_verification" className="badge badge-indigo" style={{ textDecoration: 'none', padding: '5px 11px' }}>
            For Verification: <strong>{data.statusCounts?.for_verification || 0}</strong>
          </Link>
          <Link to="/applications?status=ready_to_forward" className="badge badge-teal" style={{ textDecoration: 'none', padding: '5px 11px' }}>
            Ready to Forward: <strong>{data.statusCounts?.ready_to_forward || 0}</strong>
          </Link>
          <Link to="/applications?status=for_revision" className="badge badge-orange" style={{ textDecoration: 'none', padding: '5px 11px' }}>
            For Revision: <strong>{data.statusCounts?.for_revision || 0}</strong>
          </Link>
        </div>
      </div>

      {/* Executive Process Flow Roadmap */}
      <div className="card card-accent-top">
        <div className="card-header">
          <div>
            <h2>Assessment Process Flow</h2>
            <div className="card-subtitle">Click any stage to view and filter applications currently in that step.</div>
          </div>
          <div className="action-row">
            <span className="legend-chip"><span className="legend-dot" style={{ background: '#6b0f1a' }} />Active</span>
            <span className="legend-chip"><span className="legend-dot" style={{ background: '#059669' }} />Cleared</span>
            <Link to="/applications" className="btn btn-outline btn-sm">View All →</Link>
          </div>
        </div>
        <OverviewFlowchart
          stageCounts={sc}
          acadPending={data.acadPending}
          iasPending={data.iasPending}
        />
      </div>

      {/* Active Queues */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h2>Parallel Review Queue</h2>
              <div className="card-subtitle">Both Academic Council &amp; IAS must approve before BOT</div>
            </div>
            <Link to="/applications?stage=parallel_review" className="btn btn-outline btn-sm">See Queue</Link>
          </div>
          {data.parallelApps.length === 0 ? (
            <div className="empty-state">No applications currently awaiting Acad Council / IAS review.</div>
          ) : (
            <div className="table-wrap">
              <table className="parallel-queue-table">
                <thead>
                  <tr>
                    <th>Application</th>
                    <th style={{ textAlign: 'center', width: '160px', whiteSpace: 'nowrap' }}>Academic Council</th>
                    <th style={{ textAlign: 'center', width: '115px', whiteSpace: 'nowrap' }}>IAS</th>
                    <th style={{ textAlign: 'center', width: '130px', whiteSpace: 'nowrap' }}>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {data.parallelApps.map((p) => {
                    const age = stageAgeBadge(p.days_in_stage, 'parallel_review', 'in_progress');
                    const countdown = travelCountdown(p.start_date, 'parallel_review');
                    return (
                      <tr key={p.id}>
                        <td>
                          <Link to={`/applications/${p.id}`}><strong>{p.tracking_code}</strong></Link><br />
                          <span className="muted">{p.applicant_name} &bull; {p.destination}</span>
                          {countdown && <div style={{ marginTop: 4 }}><span className={`badge ${countdown.className}`}>{countdown.label}</span></div>}
                        </td>
                        <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                          <span className={`badge ${statusBadgeClass(p.acad_council_status)}`}>{statusLabel(p.acad_council_status)}</span>
                          {p.acad_reference_no && <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>{p.acad_reference_no}</div>}
                        </td>
                        <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                          <span className={`badge ${statusBadgeClass(p.ias_status)}`}>{statusLabel(p.ias_status)}</span>
                          {p.ias_reference_no && <div className="muted" style={{ fontSize: 11, marginTop: 3 }}>{p.ias_reference_no}</div>}
                        </td>
                        <td style={{ textAlign: 'center', verticalAlign: 'middle' }}>
                          {age && <span className={`badge ${age.className}`}>{age.label}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card card-accent-top">
          <div className="card-header card-header-divided">
            <div>
              <h2>Recent Applications</h2>
              <div className="card-subtitle">Latest activity with departure countdowns</div>
            </div>
            <Link to="/applications" className="btn btn-outline btn-sm">All Records →</Link>
          </div>
          {data.recentApps.length === 0 ? (
            <div className="empty-state">No applications yet. Click &quot;+ New Application&quot; to start.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Tracking No.</th>
                    <th>Applicant</th>
                    <th>Current Stage</th>
                    <th style={{ textAlign: 'right' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentApps.map((app) => {
                    const age = stageAgeBadge(app.days_in_stage, app.current_stage, app.overall_status);
                    const countdown = travelCountdown(app.start_date, app.current_stage);
                    const countdownColor =
                      countdown?.className === 'badge-indigo'
                        ? '#7e22ce'
                        : countdown?.className === 'badge-teal'
                          ? '#0f766e'
                          : countdown?.className === 'badge-red'
                            ? '#be123c'
                            : '#64748b';
                    return (
                      <tr
                        key={app.id}
                        className="recent-app-row"
                        onClick={() => navigate(`/applications/${app.id}`)}
                      >
                        <td>
                          <Link
                            to={`/applications/${app.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="recent-track-chip"
                          >
                            {app.tracking_code}
                          </Link>
                        </td>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--navy)', lineHeight: 1.3 }}>{app.applicant_name}</div>
                          <div className="muted" style={{ fontSize: 12, marginTop: 1 }}>{app.destination}</div>
                          {countdown && (
                            <div style={{ fontSize: 11, fontWeight: 600, color: countdownColor, marginTop: 3 }}>
                              {countdown.label}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5, color: 'var(--navy)' }}>
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: app.current_stage === 'completed' ? '#059669' : 'var(--maroon)', flexShrink: 0 }} />
                            <span>{stageLabel(app.current_stage)}</span>
                          </div>
                          {age && (
                            <div style={{ marginTop: 4 }}>
                              <span className={`badge ${age.className}`}>{age.label}</span>
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <span className={`badge ${statusBadgeClass(app.overall_status)}`}>{statusLabel(app.overall_status)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
