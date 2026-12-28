import React, { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetch, uploadDocumentSmart } from '../api.js';
import Toast from '../components/Toast.jsx';
import { ApplicationFlowchart } from '../components/Flowchart.jsx';
import {
  formatBytes,
  formatDate,
  formatDateTime,
  groupRequirements,
  statusBadgeClass,
  statusLabel,
} from '../constants.js';

export default function ApplicantPortal() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlCode = (searchParams.get('code') || '').toUpperCase();
  const [codeInput, setCodeInput] = useState(urlCode);
  const [emailInput, setEmailInput] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [reqKey, setReqKey] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [previewOfficeUrl, setPreviewOfficeUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const isImageDoc = (doc) => /\.(png|jpe?g|webp|gif)$/i.test(doc?.original_filename || '') || (doc?.mime_type || '').startsWith('image/');
  const isOfficeDoc = (doc) => /\.(docx?|xlsx?|pptx?)$/i.test(doc?.original_filename || '');

  const portalPreviewUrl = (docId) =>
    `/api/portal/${encodeURIComponent(data?.application?.tracking_code || '')}/documents/${docId}/preview?email=${encodeURIComponent(verifiedEmail)}`;

  async function openPreview(doc) {
    setPreviewError('');
    setPreviewOfficeUrl('');
    setPreviewDoc(doc);
    if (isOfficeDoc(doc)) {
      setPreviewLoading(true);
      try {
        const res = await apiFetch(`${portalPreviewUrl(doc.id)}&mode=url`);
        if (res?.url) {
          setPreviewOfficeUrl(`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(res.url)}`);
        } else {
          setPreviewError('Office preview is unavailable right now.');
        }
      } catch (err) {
        setPreviewError(err.message || 'Could not load preview.');
      } finally {
        setPreviewLoading(false);
      }
    } else {
      setPreviewLoading(false);
    }
  }

  async function confirmDeleteDoc() {
    if (!deleteTarget || !data || !verifiedEmail) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch(
        `/api/portal/${encodeURIComponent(data.application.tracking_code)}/documents/${target.id}?email=${encodeURIComponent(verifiedEmail)}`,
        { method: 'DELETE', body: { email: verifiedEmail } }
      );
      setMsg({ type: 'success', text: res.message || 'Document deleted.' });
      await fetchPortal(data.application.tracking_code, verifiedEmail);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const fetchPortal = useCallback(async (code, email) => {
    if (!code || !email) return;
    setMsg(null);
    try {
      const res = await apiFetch(
        `/api/portal/${encodeURIComponent(code)}?email=${encodeURIComponent(email)}`
      );
      setData(res);
      setVerifiedEmail(email);
      if (res.requirements?.length > 0) {
        setReqKey((prev) => prev || res.requirements[0].item_key);
      }
    } catch (err) {
      setData(null);
      setVerifiedEmail('');
      setMsg({ type: 'error', text: err.message });
    }
  }, []);

  useEffect(() => {
    if (urlCode) setCodeInput(urlCode);
  }, [urlCode]);

  async function handleLoiUpload(e) {
    e.preventDefault();
    if (!file || !data || !verifiedEmail) return;
    const encodedCode = encodeURIComponent(data.application.tracking_code);
    setBusy(true);
    setMsg(null);
    try {
      const res = await uploadDocumentSmart({
        urlInit: `/api/portal/${encodedCode}/upload-url`,
        urlConfirm: `/api/portal/${encodedCode}/upload/confirm`,
        urlFallback: `/api/portal/${encodedCode}/upload`,
        file,
        meta: {
          requirement_key: 'letter_update',
          email: verifiedEmail,
        },
      });
      setMsg({ type: 'success', text: res.message || 'Letter of Intent / Application Letter uploaded!' });
      setFile(null);
      e.target.reset();
      await fetchPortal(data.application.tracking_code, verifiedEmail);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (!file || !data || !verifiedEmail) return;
    const encodedCode = encodeURIComponent(data.application.tracking_code);
    setBusy(true);
    setMsg(null);
    try {
      const res = await uploadDocumentSmart({
        urlInit: `/api/portal/${encodedCode}/upload-url`,
        urlConfirm: `/api/portal/${encodedCode}/upload/confirm`,
        urlFallback: `/api/portal/${encodedCode}/upload`,
        file,
        meta: {
          requirement_key: reqKey || 'other',
          email: verifiedEmail,
        },
      });
      setMsg({ type: 'success', text: res.message });
      setFile(null);
      e.target.reset();
      await fetchPortal(data.application.tracking_code, verifiedEmail);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const app = data?.application;
  const canUploadRequirements = Boolean(
    app && (app.csdb_status === 'approved' || ['ielo', 'parallel_review', 'bot', 'purchasing', 'completed'].includes(app.current_stage))
  );
  const groups = groupRequirements(data?.requirements || []);
  const docsByKey = {};
  const letterUpdates = [];
  for (const d of data?.documents || []) {
    if (d.requirement_key === 'letter_update') {
      letterUpdates.push(d);
    } else {
      if (!docsByKey[d.requirement_key]) docsByKey[d.requirement_key] = [];
      docsByKey[d.requirement_key].push(d);
    }
  }

  return (
    <div className="portal-shell">
      <div className="portal-header">
        <div>
          <h1>Foreign Travel Applicant Portal</h1>
          <p>Track your application status &amp; upload your travel requirements</p>
        </div>
        <Link to="/login" className="btn btn-outline btn-sm" style={{ background: 'rgba(255,255,255,.12)', color: '#fff', borderColor: 'rgba(255,255,255,.25)' }}>
          Admin / Staff Login →
        </Link>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2>Verify Your Application</h2>
            <div className="card-subtitle">Enter both your Tracking Code and registered email address to view status and upload requirements.</div>
          </div>
        </div>
        <form
          className="portal-verify-form"
          onSubmit={(e) => {
            e.preventDefault();
            const c = codeInput.trim().toUpperCase();
            const em = emailInput.trim().toLowerCase();
            if (c && em) {
              setSearchParams({ code: c });
              fetchPortal(c, em);
            }
          }}
        >
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="Tracking Code (e.g., FTA-2026-0002)"
            required
          />
          <input
            type="email"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="Registered Email Address"
            required
          />
          <button type="submit" className="btn btn-primary">Verify &amp; Check Status</button>
        </form>
      </div>

      <Toast message={msg?.text} type={msg?.type} onClose={() => setMsg(null)} />

      {app && (
        <>
          <div className="card" style={{ paddingBottom: 12 }}>
            <div className="card-header">
              <div>
                <h2>{app.tracking_code} — {app.applicant_name}</h2>
                <div className="card-subtitle">{app.destination} &bull; {formatDate(app.start_date)} – {formatDate(app.end_date)}</div>
              </div>
              <span className={`badge ${statusBadgeClass(app.overall_status)}`}>{statusLabel(app.overall_status)}</span>
            </div>

            <div className="portal-tabs" role="tablist">
              <button
                type="button"
                className={`portal-tab ${activeTab === 'overview' ? 'active' : ''}`}
                onClick={() => setActiveTab('overview')}
              >
                Progress Tracker
              </button>
              {canUploadRequirements && groups.map((g) => {
                const uploadedInGroup = g.items.filter((i) => (docsByKey[i.key] || []).length > 0).length;
                return (
                  <button
                    key={g.id}
                    type="button"
                    className={`portal-tab ${activeTab === g.id ? 'active' : ''}`}
                    onClick={() => setActiveTab(g.id)}
                  >
                    {g.id === 'ias_submission' ? 'IAS Submission' : 'Assessment Reqs'} ({uploadedInGroup}/{g.items.length})
                  </button>
                );
              })}
            </div>

            {activeTab === 'overview' && (
              <>
                {(app.overall_status === 'for_revision' || app.overall_status === 'disapproved' || (data.documents || []).some((d) => d.doc_status === 'needs_revision')) && (
                  <div
                    className={`alert ${app.overall_status === 'disapproved' ? 'alert-error' : 'alert-warning'}`}
                    style={{ marginBottom: 12 }}
                  >
                    <strong>
                      {app.overall_status === 'disapproved'
                        ? 'Application Disapproved'
                        : 'Action Required — Revision Requested'}
                    </strong>
                    <div style={{ fontSize: 12.5, marginTop: 4 }}>
                      {app.overall_status === 'disapproved'
                        ? 'Please contact the BSC IELO office for details regarding your travel request.'
                        : 'One or more documents or letters need revision. Please check the highlighted notes below and re-upload updated files.'}
                    </div>
                  </div>
                )}
                <ApplicationFlowchart app={app} />
                {!canUploadRequirements && (
                  ['applicant', 'loi'].includes(app.current_stage) ? (
                    <>
                      <div className="alert alert-info" style={{ marginTop: 12, marginBottom: 12 }}>
                        Please upload your <strong>Letter of Intent / Application Letter</strong> below to begin <strong>LOI Review</strong>. Once reviewed, it will be forwarded to <strong>CSDB</strong>.
                      </div>
                      {app.overall_status !== 'disapproved' && (
                        <form onSubmit={handleLoiUpload} style={{ marginBottom: 14, padding: 14, background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: 10 }}>
                          <h3 style={{ margin: '0 0 6px', fontSize: 14, color: 'var(--navy)' }}>Upload Letter of Intent / Application Letter</h3>
                          <div style={{ marginBottom: 10, padding: '8px 11px', borderRadius: 8, background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: 12, lineHeight: 1.45 }}>
                            <strong>Note:</strong> Accepted formats: PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP, GIF (max 10 MB). If uploading a photo, please make sure it is <strong>clear, well-lit, and fully readable</strong>.
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                            <input
                              type="file"
                              accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.gif"
                              onChange={(e) => setFile(e.target.files?.[0] || null)}
                              required
                              style={{ flex: '1 1 220px', minWidth: 0 }}
                            />
                            <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                              {busy ? 'Uploading...' : 'Upload Letter'}
                            </button>
                          </div>
                        </form>
                      )}
                    </>
                  ) : (
                    <div className="alert alert-info" style={{ marginTop: 12, marginBottom: 4 }}>
                      Your Letter of Intent / Application Letter has been forwarded to <strong>CSDB</strong> for review. The full requirements checklist will unlock once <strong>CSDB approves</strong> your application (Step 4 — IELO).
                    </div>
                  )
                )}
                {letterUpdates.length > 0 && (
                  <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                    <h3 style={{ margin: '0 0 8px', fontSize: 13.5, color: 'var(--navy)' }}>Letter &amp; Decision Updates from Office</h3>
                    {letterUpdates.map((doc) => {
                      const canDelete = doc.uploaded_by_type === 'applicant' && doc.doc_status !== 'verified';
                      return (
                      <div key={doc.id} className="req-file-row">
                        <div>
                          <button type="button" className="file-preview-link" onClick={() => openPreview(doc)}>
                            <strong>{doc.original_filename}</strong>
                          </button>
                          <span className="muted"> ({formatBytes(doc.file_size)} &bull; by {String(doc.uploaded_by_type || '').toUpperCase()} &bull; {formatDateTime(doc.uploaded_at)})</span>
                          {doc.review_note && (
                            <div style={{ fontSize: 12, color: 'var(--text)', marginTop: 2 }}>
                              <strong>Note:</strong> {doc.review_note}
                            </div>
                          )}
                        </div>
                        <div className="action-row">
                          <span className={`badge ${doc.doc_status === 'verified' ? 'badge-green' : doc.doc_status === 'needs_revision' ? 'badge-orange' : 'badge-gray'}`}>
                            {doc.doc_status === 'verified' ? 'Approved Letter' : doc.doc_status === 'needs_revision' ? 'Needs Revision' : 'Update'}
                          </span>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => openPreview(doc)}>Preview</button>
                          {canDelete && (
                            <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => setDeleteTarget(doc)}>Delete</button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {canUploadRequirements && activeTab !== 'overview' && (
          <div className="card">
            <div className="card-header">
              <div>
                <h2>Upload Travel Requirements</h2>
                <div className="card-subtitle">Accepted formats: PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP, GIF (max 10 MB per file).</div>
              </div>
            </div>

            <form onSubmit={handleUpload} style={{ marginBottom: 18, padding: 14, background: 'var(--surface-alt)', border: '1px solid var(--border)', borderRadius: 10 }}>
              <div style={{ marginBottom: 10, padding: '8px 11px', borderRadius: 8, background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: 12, lineHeight: 1.45 }}>
                <strong>Note:</strong> If you are uploading a photo, please make sure it is <strong>clear, well-lit, and fully readable</strong> (no blur or cut-off edges).
              </div>
              <div className="form-grid">
                <div className="form-group" style={{ marginBottom: 8 }}>
                  <label>Requirement Type *</label>
                  <select value={reqKey} onChange={(e) => setReqKey(e.target.value)}>
                    {groups.map((group) => (
                      <optgroup key={group.id} label={group.title}>
                        {group.items.map((r) => (
                          <option key={r.key} value={r.key}>{r.indent ? '↳ ' : ''}{r.code} {r.label}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ marginBottom: 8 }}>
                  <label>Select File *</label>
                  <input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.gif" onChange={(e) => setFile(e.target.files?.[0] || null)} required />
                </div>
              </div>
              <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                {busy ? 'Uploading...' : 'Upload Requirement'}
              </button>
            </form>

            {groups.filter((g) => g.id === activeTab).map((group) => (
              <div key={group.id} style={{ marginBottom: 20 }}>
                <div style={{ marginBottom: 10, paddingBottom: 6, borderBottom: '2px solid var(--border)' }}>
                  <h3 style={{ margin: 0, fontSize: 14, color: 'var(--navy)' }}>{group.title}</h3>
                  <div className="muted" style={{ fontSize: 12 }}>{group.subtitle}</div>
                </div>
                {group.items.map((r) => {
                  const uploaded = docsByKey[r.key] || [];
                  const isVerified = uploaded.some((d) => d.doc_status === 'verified');
                  const needsRev = uploaded.some((d) => d.doc_status === 'needs_revision');
                  return (
                    <div
                      key={r.key}
                      className="req-item"
                      style={{
                        ...(r.indent ? { marginLeft: 28, borderLeft: '3px solid var(--maroon-border)' } : {}),
                        ...(isVerified ? { borderColor: '#6ee7b7', background: '#f0fdf4' } : {}),
                        ...(needsRev ? { borderColor: '#fb923c', background: '#fff7ed' } : {}),
                      }}
                    >
                      <div className="req-item-head">
                        <div>
                          <strong>{r.code} {r.label}</strong>{' '}
                          <span className={`badge ${r.required ? 'badge-amber' : 'badge-gray'}`}>{r.required ? 'Required' : 'Optional'}</span>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {r.desc}{' '}
                            {r.link && <a href={r.link} target="_blank" rel="noreferrer">{r.link} ↗</a>}
                          </div>
                        </div>
                        <span className={`badge ${isVerified ? 'badge-green' : needsRev ? 'badge-orange' : uploaded.length > 0 ? 'badge-teal' : 'badge-gray'}`}>
                          {isVerified
                            ? '✓ Verified'
                            : needsRev
                              ? 'Needs Revision'
                              : uploaded.length > 0
                                ? `Uploaded (${uploaded.length})`
                                : 'Pending'}
                        </span>
                      </div>
                      {uploaded.map((doc) => {
                        const docVerified = doc.doc_status === 'verified';
                        const docNeedsRev = doc.doc_status === 'needs_revision';
                        const canDelete = doc.uploaded_by_type === 'applicant' && !docVerified;
                        return (
                        <div key={doc.id} className="req-file-row">
                          <div>
                            <button type="button" className="file-preview-link" onClick={() => openPreview(doc)}>
                              <strong>{doc.original_filename}</strong>
                            </button>
                            <span className="muted"> ({formatBytes(doc.file_size)} &bull; {formatDateTime(doc.uploaded_at)})</span>
                            {doc.review_note && (
                              <div style={{ fontSize: 12, color: docVerified ? '#047857' : docNeedsRev ? '#c2410c' : 'var(--text)', marginTop: 2 }}>
                                <strong>Reviewer Note:</strong> {doc.review_note}
                              </div>
                            )}
                          </div>
                          <div className="action-row">
                            {(uploaded.length > 1 || !docVerified) && (
                              <span className={`badge ${doc.doc_status === 'pending' ? 'badge-indigo' : statusBadgeClass(doc.doc_status)}`}>
                                {docVerified ? '✓ Verified' : doc.doc_status === 'pending' ? 'For Review' : statusLabel(doc.doc_status)}
                              </span>
                            )}
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openPreview(doc)}>Preview</button>
                            {canDelete && (
                              <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => setDeleteTarget(doc)}>Delete</button>
                            )}
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          )}
        </>
      )}

      {previewDoc && (
        <div className="preview-backdrop" onClick={() => setPreviewDoc(null)}>
          <div className="preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="preview-modal-head">
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {previewDoc.original_filename}
                </strong>
                <span className="muted" style={{ fontSize: 11.5 }}>{previewDoc.requirement_label}</span>
              </div>
              <div className="action-row">
                <a
                  href={isOfficeDoc(previewDoc) && previewOfficeUrl ? previewOfficeUrl : portalPreviewUrl(previewDoc.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  Open Tab↗
                </a>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setPreviewDoc(null)}
                  aria-label="Close preview"
                  style={{ padding: '6px 9px' }}
                >
                  ×
                </button>
              </div>
            </div>
            <div className="preview-modal-body">
              {isImageDoc(previewDoc) ? (
                <img src={portalPreviewUrl(previewDoc.id)} alt={previewDoc.original_filename} />
              ) : isOfficeDoc(previewDoc) ? (
                previewLoading ? (
                  <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>Loading document preview...</div>
                ) : previewError ? (
                  <div style={{ padding: 40, textAlign: 'center', color: '#b91c1c' }}>{previewError}</div>
                ) : (
                  <iframe src={previewOfficeUrl} title={previewDoc.original_filename} />
                )
              ) : (
                <iframe src={portalPreviewUrl(previewDoc.id)} title={previewDoc.original_filename} />
              )}
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="preview-backdrop" onClick={() => setDeleteTarget(null)}>
          <div className="preview-modal" style={{ maxWidth: 420, height: 'auto', borderTop: '4px solid #dc2626' }} onClick={(e) => e.stopPropagation()}>
            <div className="preview-modal-head" style={{ background: '#fff' }}>
              <strong style={{ fontSize: 15, color: 'var(--navy)' }}>Delete Uploaded File</strong>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(null)} style={{ padding: '4px 9px' }}>×</button>
            </div>
            <div style={{ padding: '16px 20px', fontSize: 13.5, color: 'var(--text)' }}>
              Remove <strong>{deleteTarget.original_filename}</strong>? You can upload a replacement file afterwards.
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(null)}>Cancel</button>
                <button type="button" className="btn btn-danger btn-sm" onClick={confirmDeleteDoc}>Delete File</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
