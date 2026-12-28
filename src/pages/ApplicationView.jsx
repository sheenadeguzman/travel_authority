import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch, downloadDocumentUrl, downloadZipUrl, previewDocumentUrl, uploadDocumentSmart } from '../api.js';
import { ApplicationFlowchart } from '../components/Flowchart.jsx';
import {
  STAGE_MAP,
  formatBytes,
  formatDate,
  formatDateTime,
  groupRequirements,
  stageAgeBadge,
  stageLabel,
  statusBadgeClass,
  statusLabel,
  travelCountdown,
} from '../constants.js';

export default function ApplicationView({ user }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [payload, setPayload] = useState(null);
  const [reqRows, setReqRows] = useState([]);
  const [qrData, setQrData] = useState(null);
  const [flash, setFlash] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [acadRemarks, setAcadRemarks] = useState('');
  const [acadRef, setAcadRef] = useState('');
  const [iasRemarks, setIasRemarks] = useState('');
  const [iasRef, setIasRef] = useState('');
  const [postStatus, setPostStatus] = useState('pending');
  const [postNotes, setPostNotes] = useState('');
  const [uploadKey, setUploadKey] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [letterFile, setLetterFile] = useState(null);
  const [letterStatus, setLetterStatus] = useState('verified');
  const [letterNote, setLetterNote] = useState('');
  const [officeFile, setOfficeFile] = useState({ acad_council: null, ias: null, bot: null });
  const [previewDoc, setPreviewDoc] = useState(null);
  const [showForwardFilter, setShowForwardFilter] = useState(false);
  const [previewOfficeUrl, setPreviewOfficeUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  async function handleOfficeUpload(officeKey, officeLabel, remarksText) {
    const file = officeFile[officeKey];
    if (!file) return;
    setBusy(true);
    setFlash(null);
    try {
      await uploadDocumentSmart({
        urlInit: `/api/applications/${id}/documents/upload-url`,
        urlConfirm: `/api/applications/${id}/documents/confirm`,
        urlFallback: `/api/applications/${id}/documents`,
        file,
        meta: {
          requirement_key: 'letter_update',
          doc_status: 'verified',
          review_note: `[${officeLabel}]${remarksText?.trim() ? ' ' + remarksText.trim() : ' Attachment uploaded'}`,
        },
      });
      setOfficeFile((prev) => ({ ...prev, [officeKey]: null }));
      setFlash({ type: 'success', text: `${officeLabel} attachment uploaded.` });
      await load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }
  const [reviewModal, setReviewModal] = useState(null); // { doc, status, note }
  const [editModal, setEditModal] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [confirmModal, setConfirmModal] = useState(null); // { title, message, tone, confirmLabel, onConfirm }
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);

  function toDatetimeLocal(val) {
    if (!val) return '';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function toDateInput(val) {
    if (!val) return '';
    const s = String(val);
    return s.length >= 10 ? s.slice(0, 10) : '';
  }

  function openEditModal(a) {
    setEditModal({
      applicant_name: a.applicant_name || '',
      applicant_email: a.applicant_email || '',
      department: a.department || '',
      position: a.position || '',
      destination: a.destination || '',
      event_title: a.event_title || '',
      purpose: a.purpose || '',
      start_date: toDateInput(a.start_date),
      end_date: toDateInput(a.end_date),
      estimated_budget: a.estimated_budget ?? 0,
      funding_source: a.funding_source || '',
      letter_received_at: toDatetimeLocal(a.letter_received_at),
    });
  }

  async function submitEdit(e) {
    e.preventDefault();
    if (!editModal) return;
    setEditSaving(true);
    setFlash(null);
    try {
      const res = await apiFetch(`/api/applications/${id}`, { method: 'PATCH', body: editModal });
      setEditModal(null);
      setFlash({ type: 'success', text: res.message });
      await load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    } finally {
      setEditSaving(false);
    }
  }

  async function openPreview(doc) {
    setZoom(1);
    setPreviewError('');
    setPreviewOfficeUrl('');
    setPreviewDoc(doc);
    if (isOfficeDoc(doc)) {
      setPreviewLoading(true);
      try {
        const res = await apiFetch(`/api/documents/${doc.id}/preview-url`);
        if (res?.url) {
          setPreviewOfficeUrl(`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(res.url)}`);
        } else {
          setPreviewError('Office document preview is only available when Supabase Storage is active.');
        }
      } catch (err) {
        setPreviewError(err.message || 'Could not load document preview.');
      } finally {
        setPreviewLoading(false);
      }
    } else {
      setPreviewLoading(false);
    }
  }

  function isImageDoc(doc) {
    return /\.(png|jpe?g|webp|gif)$/i.test(doc?.original_filename || '') || (doc?.mime_type || '').startsWith('image/');
  }
  function isPdfDoc(doc) {
    return /\.pdf$/i.test(doc?.original_filename || '') || doc?.mime_type === 'application/pdf';
  }
  function isOfficeDoc(doc) {
    return /\.(docx?|xlsx?|pptx?)$/i.test(doc?.original_filename || '');
  }
  function isTextDoc(doc) {
    return /\.(txt|csv)$/i.test(doc?.original_filename || '') || (doc?.mime_type || '').startsWith('text/');
  }
  function isPreviewable(doc) {
    return isImageDoc(doc) || isPdfDoc(doc) || isOfficeDoc(doc) || isTextDoc(doc);
  }

  const load = useCallback(async () => {
    try {
      const [data, reqs] = await Promise.all([
        apiFetch(`/api/applications/${id}`),
        apiFetch('/api/requirements'),
      ]);
      setPayload(data);
      setReqRows(reqs);
      if (reqs.length > 0 && !uploadKey) setUploadKey(reqs[0].item_key);
      setAcadRef(data.application.acad_reference_no || '');
      setIasRef(data.application.ias_reference_no || '');
      setPostStatus(data.application.post_travel_status || 'pending');
      setPostNotes(data.application.post_travel_notes || '');
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    }
  }, [id, uploadKey]);

  useEffect(() => {
    load();
    apiFetch(`/api/applications/${id}/qr`).then(setQrData).catch(() => {});
  }, [id]);

  // Auto-dismiss floating toast notification after 3.5s
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 3500);
    return () => clearTimeout(t);
  }, [flash]);

  async function executeAction(body) {
    setBusy(true);
    setFlash(null);
    try {
      const res = await apiFetch(`/api/applications/${id}/action`, { method: 'POST', body });
      setFlash({ type: 'success', text: res.message });
      setRemarks('');
      setAcadRemarks('');
      setIasRemarks('');
      await load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  function runAction(body, confirmText = null) {
    if (confirmText) {
      const act = String(body?.action || '');
      const isDanger = act.includes('disapprove');
      const isWarn = act.includes('revert') || act.includes('return');
      const isApprove = act.includes('approve') || act === 'purchasing_done';
      setConfirmModal({
        title: isDanger
          ? 'Confirm Disapproval'
          : isWarn
            ? 'Confirm Revert / Undo'
            : isApprove
              ? 'Confirm Approval'
              : 'Confirm Action',
        message: confirmText,
        tone: isDanger ? 'danger' : isWarn ? 'warning' : isApprove ? 'success' : 'primary',
        confirmLabel: isDanger
          ? 'Yes, Disapprove'
          : isWarn
            ? 'Yes, Undo / Revert'
            : isApprove
              ? 'Yes, Approve'
              : 'Confirm',
        onConfirm: () => executeAction(body),
      });
      return;
    }
    return executeAction(body);
  }

  function handleDelete() {
    setConfirmModal({
      title: 'Delete Application',
      message: 'Delete this application and all uploaded files? This action cannot be undone.',
      tone: 'danger',
      confirmLabel: 'Yes, Delete',
      onConfirm: async () => {
        setBusy(true);
        try {
          await apiFetch(`/api/applications/${id}`, { method: 'DELETE' });
          navigate('/applications');
        } catch (err) {
          setFlash({ type: 'error', text: err.message });
          setBusy(false);
        }
      },
    });
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (!uploadFile) return;
    setBusy(true);
    setFlash(null);
    try {
      const res = await uploadDocumentSmart({
        urlInit: `/api/applications/${id}/documents/upload-url`,
        urlConfirm: `/api/applications/${id}/documents/confirm`,
        urlFallback: `/api/applications/${id}/documents`,
        file: uploadFile,
        meta: {
          requirement_key: uploadKey || 'other',
        },
      });
      setFlash({ type: 'success', text: res.message });
      setUploadFile(null);
      e.target.reset();
      await load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleLetterUpload(e) {
    e.preventDefault();
    if (!letterFile) return;
    setBusy(true);
    setFlash(null);
    try {
      const res = await uploadDocumentSmart({
        urlInit: `/api/applications/${id}/documents/upload-url`,
        urlConfirm: `/api/applications/${id}/documents/confirm`,
        urlFallback: `/api/applications/${id}/documents`,
        file: letterFile,
        meta: {
          requirement_key: 'letter_update',
          doc_status: letterStatus,
          review_note: letterNote,
        },
      });
      setFlash({ type: 'success', text: res.message });
      setLetterFile(null);
      setLetterNote('');
      e.target.reset();
      await load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function applyVisibilityPreset(preset) {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/applications/${id}/documents/visibility-preset`, {
        method: 'POST',
        body: { preset },
      });
      await load();
      setFlash({ type: 'success', text: res.message || 'Visibility updated.' });
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function toggleDocVisibility(doc, field) {
    const nextVal = !Boolean(doc[field] ?? true);
    setPayload((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        documents: prev.documents.map((d) =>
          d.id === doc.id ? { ...d, [field]: nextVal } : d
        ),
      };
    });
    try {
      await apiFetch(`/api/documents/${doc.id}/visibility`, {
        method: 'PATCH',
        body: { [field]: nextVal },
      });
      setFlash({ type: 'success', text: 'Office visibility updated.' });
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
      await load();
    }
  }

  function handleDeleteDocument(doc) {
    setConfirmModal({
      title: 'Delete Uploaded Document',
      message: `Remove "${doc.original_filename}" permanently? This action cannot be undone.`,
      tone: 'danger',
      confirmLabel: 'Delete File',
      onConfirm: async () => {
        setConfirmModal(null);
        setBusy(true);
        setFlash(null);
        try {
          const res = await apiFetch(`/api/applications/${id}/documents/${doc.id}`, { method: 'DELETE' });
          setFlash({ type: 'success', text: res.message || 'Document deleted.' });
          await load();
        } catch (err) {
          setFlash({ type: 'error', text: err.message });
        } finally {
          setBusy(false);
        }
      },
    });
  }

  function openReviewModal(doc, docStatus) {
    setReviewModal({ doc, status: docStatus, note: doc.review_note || '' });
  }

  async function submitDocReview(e) {
    e.preventDefault();
    if (!reviewModal) return;
    setBusy(true);
    try {
      await apiFetch(`/api/documents/${reviewModal.doc.id}`, {
        method: 'PATCH',
        body: { doc_status: reviewModal.status, review_note: reviewModal.note.trim() },
      });
      setFlash({
        type: reviewModal.status === 'verified' ? 'success' : 'info',
        text:
          reviewModal.status === 'verified'
            ? `Verified: "${reviewModal.doc.original_filename}" is now marked as Verified.`
            : `"${reviewModal.doc.original_filename}" was marked as Needs Revision.`,
      });
      setReviewModal(null);
      await load();
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  if (!payload) {
    return flash ? <div className={`alert alert-${flash.type}`}>{flash.text}</div> : <div className="card muted">Loading application...</div>;
  }

  const { application: app, documents, logs } = payload;
  const stage = app.current_stage;
  const groups = groupRequirements(reqRows);
  const docsByKey = {};
  for (const d of documents) {
    if (!docsByKey[d.requirement_key]) docsByKey[d.requirement_key] = [];
    docsByKey[d.requirement_key].push(d);
  }

  const letterUpdates = documents.filter((d) => d.requirement_key === 'letter_update');
  const canUploadLetterUpdate =
    user?.role === 'admin' ||
    user?.role === 'staff' ||
    (user?.role === 'csdb' && app.current_stage === 'csdb') ||
    ((user?.role === 'acad_council' || user?.role === 'ias') && app.current_stage === 'parallel_review') ||
    (user?.role === 'bot' && app.current_stage === 'bot');

  const requiredItems = reqRows.filter((r) => Boolean(r.is_required));
  const uploadedReqCount = requiredItems.filter((r) => (docsByKey[r.item_key] || []).length > 0).length;
  const verifiedReqCount = requiredItems.filter((r) => (docsByKey[r.item_key] || []).some((d) => d.doc_status === 'verified')).length;
  const allUploaded = uploadedReqCount >= requiredItems.length;

  const countdown = travelCountdown(app.start_date, app.current_stage);
  const age = stageAgeBadge(app.days_in_stage, app.current_stage, app.overall_status);

  return (
    <>
      {flash && (
        <div className={`toast-popup toast-${flash.type} no-print`} role="status">
          <span>{flash.text}</span>
          <button type="button" className="toast-close" onClick={() => setFlash(null)} aria-label="Close">×</button>
        </div>
      )}

      {/* Print-only Header with QR Code */}
      <div className="print-only print-header">
        <div>
          <h1 style={{ margin: 0, fontSize: 18 }}>FOREIGN TRAVEL ASSESSMENT — ROUTING SLIP</h1>
          <div style={{ fontSize: 12, marginTop: 4 }}>
            <strong>{app.tracking_code}</strong> &bull; {app.applicant_name} ({app.department})
          </div>
          <div style={{ fontSize: 11, color: '#475569' }}>
            {app.destination} &bull; {formatDate(app.start_date)} – {formatDate(app.end_date)} &bull; Printed {new Date().toLocaleDateString()}
          </div>
        </div>
        {qrData?.dataUrl && (
          <img src={qrData.dataUrl} alt="Tracking QR" style={{ width: 76, height: 76 }} />
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2>{app.tracking_code} — {app.applicant_name}</h2>
            <div className="card-subtitle">
              {app.department}{app.position ? ` • ${app.position}` : ''}
            </div>
          </div>
          <div className="action-row no-print">
            {countdown && <span className={`badge ${countdown.className}`}>{countdown.label}</span>}
            {age && <span className={`badge ${age.className}`}>{age.label}</span>}
            <span className={`badge ${statusBadgeClass(app.overall_status)}`}>{statusLabel(app.overall_status)}</span>
            {(user?.role === 'admin' || user?.role === 'staff') && (
              <button
                type="button"
                onClick={() => openEditModal(app)}
                className="btn btn-outline btn-sm"
                title="Edit application details"
                aria-label="Edit application details"
                style={{ padding: '6px 9px' }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            )}
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={handleDelete}
                className="btn btn-danger btn-sm"
                title="Delete application"
                aria-label="Delete application"
                style={{ padding: '6px 9px' }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                  <path d="M10 11v6" />
                  <path d="M14 11v6" />
                  <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                </svg>
              </button>
            )}
          </div>
        </div>

        <ApplicationFlowchart app={app} />
        <div className="legend-row no-print">
          <span><span className="legend-dot" style={{ background: '#059669' }} />Completed / Approved</span>
          <span><span className="legend-dot" style={{ background: 'var(--maroon, #6b0f1a)' }} />Current Stage / Pending</span>
          <span><span className="legend-dot" style={{ background: '#c2410c' }} />Returned for Revision</span>
          <span><span className="legend-dot" style={{ background: '#dc2626' }} />Disapproved</span>
          <span><span className="legend-dot" style={{ background: '#cbd5e1' }} />Upcoming</span>
        </div>
      </div>

      {/* Stage Action Panel (hidden on print) */}
      <div className="card card-accent-top no-print">
        <div className="card-header card-header-divided">
          <div>
            <h2>Current Stage Action: <span style={{ color: 'var(--maroon)' }}>{stageLabel(stage)}</span></h2>
            <div className="card-subtitle">{STAGE_MAP[stage]?.desc || ''}</div>
          </div>
          <div className="action-row">
            {user?.role === 'admin' && stage !== 'applicant' && (
              <button
                type="button"
                disabled={busy}
                className="btn btn-outline btn-sm"
                title="Undo approval and revert to previous step"
                onClick={() =>
                  runAction(
                    { action: 'revert_stage', remarks },
                    'Revert this application back to the previous step? This will reset the approval and record the change in Activity Logs.'
                  )
                }
              >
                ↶ Revert Step
              </button>
            )}
            <span className="badge badge-gray">{stageLabel(stage)}</span>
          </div>
        </div>

        {app.overall_status === 'disapproved' ? (
          <div className="alert alert-error">
            This application has been marked as <strong>Disapproved</strong>.
            {user?.role === 'admin' && (
              <div style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => runAction({ action: 'reopen' })}>
                  Reopen Application (Admin)
                </button>
              </div>
            )}
          </div>
        ) : stage === 'applicant' ? (
          <>
            <div className="form-group">
              <label>Remarks</label>
              <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional notes before forwarding to LOI" />
            </div>
            <button type="button" disabled={busy} className="btn btn-primary" onClick={() => runAction({ action: 'to_loi', remarks })}>
              Forward to LOI Review →
            </button>
          </>
        ) : stage === 'loi' ? (
          <>
            <div className="form-group">
              <label>LOI Review Remarks</label>
              <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional remarks on Letter of Intent" />
            </div>
            <div className="action-row">
              <button type="button" disabled={busy} className="btn btn-primary" onClick={() => runAction({ action: 'to_csdb', remarks }, 'Confirm endorsing this LOI to CSDB?')}>Endorse LOI to CSDB →</button>
              <button type="button" disabled={busy} className="btn btn-warning" onClick={() => runAction({ action: 'return_revision', remarks })}>Return for Revision</button>
            </div>
          </>
        ) : stage === 'csdb' ? (
          <>
            <p className="muted" style={{ marginTop: 0 }}>If CSDB approves, the application proceeds to <strong>IELO</strong> and notifies the applicant to upload requirements.</p>
            <div className="form-group">
              <label>CSDB Remarks</label>
              <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Enter CSDB assessment notes" />
            </div>
            <div className="action-row">
              <button type="button" disabled={busy} className="btn btn-success" onClick={() => runAction({ action: 'csdb_approve', remarks }, 'Confirm CSDB approval? This will unlock requirements upload for the applicant and move to IELO.')}>CSDB Approve → Proceed to IELO</button>
              <button type="button" disabled={busy} className="btn btn-warning" onClick={() => runAction({ action: 'csdb_return', remarks })}>Return for Revision</button>
              <button type="button" disabled={busy} className="btn btn-danger" onClick={() => runAction({ action: 'csdb_disapprove', remarks }, 'Mark this application as Disapproved by CSDB?')}>Disapprove</button>
            </div>
          </>
        ) : stage === 'ielo' ? (
          <>
            <div className={`gate-box ${allUploaded ? 'is-complete' : ''}`}>
              <div className="gate-box-top">
                <div>
                  <strong>Completion Gate</strong>
                  <span className="gate-box-sub">
                    {allUploaded
                      ? 'All required documents are uploaded and ready to forward.'
                      : 'All required documents must be uploaded before forwarding to Acad Council & IAS.'}
                  </span>
                </div>
                <div className="gate-stats">
                  <span className="gate-stat-pill"><strong>{uploadedReqCount}/{requiredItems.length}</strong> Uploaded</span>
                  <span className="gate-stat-pill is-green"><strong>{verifiedReqCount}/{requiredItems.length}</strong> Verified</span>
                </div>
              </div>
              <div className="gate-bar">
                <div
                  className="gate-bar-fill"
                  style={{ width: `${requiredItems.length ? Math.round((uploadedReqCount / requiredItems.length) * 100) : 0}%` }}
                />
              </div>
            </div>
            {['admin', 'staff'].includes(user?.role) && documents.filter((d) => d.requirement_key !== 'letter_update').length > 0 && (() => {
              const reqDocs = documents.filter((d) => d.requirement_key !== 'letter_update');
              const acadCount = reqDocs.filter((d) => Boolean(d.visible_acad ?? true)).length;
              const iasCount = reqDocs.filter((d) => Boolean(d.visible_ias ?? true)).length;
              const botCount = reqDocs.filter((d) => Boolean(d.visible_bot ?? true)).length;
              return (
                <div style={{ marginTop: 12, border: '1px solid var(--border)', borderRadius: 10, background: '#f8fafc', overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '10px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <strong style={{ fontSize: 12.5, color: 'var(--navy)' }}>Documents to Forward</strong>
                      <span className="badge badge-gray" style={{ fontSize: 11 }}>Acad: {acadCount}/{reqDocs.length}</span>
                      <span className="badge badge-gray" style={{ fontSize: 11 }}>IAS: {iasCount}/{reqDocs.length}</span>
                      <span className="badge badge-gray" style={{ fontSize: 11 }}>BOT: {botCount}/{reqDocs.length}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                      <button
                        type="button"
                        disabled={busy}
                        className="btn btn-outline btn-sm"
                        onClick={() => applyVisibilityPreset('by_group')}
                        title="Acad: Assessment Reqs, IAS: IAS Submission, BOT: All"
                        style={{ fontSize: 11.5, padding: '5px 10px' }}
                      >
                        By Group
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className="btn btn-outline btn-sm"
                        onClick={() => applyVisibilityPreset('all')}
                        style={{ fontSize: 11.5, padding: '5px 10px' }}
                      >
                        Share All
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setShowForwardFilter((v) => !v)}
                        style={{ fontSize: 11.5, padding: '5px 10px' }}
                      >
                        {showForwardFilter ? 'Hide Filter' : 'Filter Files'}
                      </button>
                    </div>
                  </div>
                  {showForwardFilter && (
                    <div style={{ borderTop: '1px solid var(--border)', background: '#fff', maxHeight: 280, overflowY: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                        <thead>
                          <tr style={{ background: '#f8fafc', borderBottom: '1px solid var(--border)', fontSize: 11, textTransform: 'uppercase', color: '#64748b' }}>
                            <th style={{ textAlign: 'left', padding: '8px 12px' }}>Document</th>
                            <th style={{ textAlign: 'center', padding: '8px 10px', width: 96 }}>Acad Council</th>
                            <th style={{ textAlign: 'center', padding: '8px 10px', width: 70 }}>IAS</th>
                            <th style={{ textAlign: 'center', padding: '8px 10px', width: 70 }}>BOT</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reqDocs.map((doc) => (
                            <tr key={doc.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                              <td style={{ padding: '8px 12px' }}>
                                <div style={{ fontWeight: 600, color: 'var(--navy)' }}>{doc.requirement_label}</div>
                                <div className="muted" style={{ fontSize: 11 }}>{doc.original_filename}</div>
                              </td>
                              {['visible_acad', 'visible_ias', 'visible_bot'].map((field) => (
                                <td key={field} style={{ textAlign: 'center', padding: '8px 10px' }}>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(doc[field] ?? true)}
                                    onChange={() => toggleDocVisibility(doc, field)}
                                    style={{ width: 15, height: 15, accentColor: 'var(--maroon)', cursor: 'pointer' }}
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })()}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
                marginTop: 14,
              }}
            >
              <div className="form-group" style={{ flex: '1 1 320px', marginBottom: 0 }}>
                <label>IELO Forwarding Remarks</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g., Complete requirements checked and forwarded to both offices"
                />
              </div>
              <div className="action-row" style={{ flexShrink: 0, flexWrap: 'wrap', gap: 8 }}>
                <button type="button" disabled={busy} className="btn btn-outline" onClick={() => runAction({ action: 'request_reqs_again', remarks })}>
                  Send Reminder to Applicant
                </button>
                <button
                  type="button"
                  disabled={busy || !allUploaded}
                  className="btn btn-primary"
                  onClick={() => runAction({
                    action: 'forward_parallel',
                    remarks,
                  })}
                >
                  Forward to Acad Council &amp; IAS →
                </button>
              </div>
            </div>
          </>
        ) : stage === 'parallel_review' ? (
          <>
            {user?.role !== 'ias' && user?.role !== 'acad_council' && (
              <div className="alert alert-info">
                <strong>Important Rule:</strong> Academic Council and IAS are <strong>separate offices</strong>. Both receive the requirements and <strong>both must approve</strong> before the application advances to <strong>BOT</strong>.
              </div>
            )}
            <div className={user?.role === 'ias' || user?.role === 'acad_council' ? '' : 'grid-2'}>
              {user?.role !== 'ias' && (
              <div style={{ border: '1px solid #e2e8f0', borderLeft: '4px solid var(--maroon)', borderRadius: 12, padding: 20, background: '#fff' }}>
                <div className="card-header" style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid #f1f5f9' }}>
                  <div>
                    <h2 style={{ fontSize: 15.5, color: 'var(--navy)' }}>Academic Council</h2>
                    <div className="muted" style={{ fontSize: 11.5, marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
                      <span><strong>Forwarded:</strong> {formatDateTime(app.acad_forwarded_at)}</span>
                      <span><strong>Last update:</strong> {formatDateTime(app.acad_council_updated_at)}</span>
                    </div>
                  </div>
                  <span className={`badge ${statusBadgeClass(app.acad_council_status)}`}>{statusLabel(app.acad_council_status)}</span>
                </div>
                {app.acad_council_remarks && (
                  <div style={{ padding: '8px 12px', marginBottom: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12.5, color: '#334155' }}>
                    <strong>Latest Remarks:</strong> {app.acad_council_remarks}
                  </div>
                )}
                <div className="form-grid" style={{ alignItems: 'start', gap: 16, marginBottom: 14 }}>
                  <div style={{ display: 'grid', gap: 10 }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Reference / Resolution #</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input type="text" value={acadRef} onChange={(e) => setAcadRef(e.target.value)} placeholder="e.g., AC-2026-104" style={{ flex: 1, minWidth: 0 }} />
                        <button type="button" disabled={busy} className="btn btn-outline btn-sm" style={{ flexShrink: 0, height: 38, padding: '0 12px' }} onClick={() => runAction({ action: 'parallel_update_ref', office: 'acad_council', acad_reference_no: acadRef })}>Save Ref</button>
                      </div>
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Academic Council Remarks</label>
                      <input type="text" value={acadRemarks} onChange={(e) => setAcadRemarks(e.target.value)} placeholder="Enter decision note..." />
                    </div>
                  </div>
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f8fafc', border: '1px dashed #cbd5e1', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label style={{ margin: 0 }}>Upload Attachment / Signed Endorsement <span className="muted" style={{ fontWeight: 500 }}>(optional)</span></label>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.gif"
                      onChange={(e) => setOfficeFile((p) => ({ ...p, acad_council: e.target.files?.[0] || null }))}
                      style={{ width: '100%', minWidth: 0, height: 38, padding: '6px 10px' }}
                    />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span className="muted" style={{ fontSize: 11 }}>PDF, PNG, JPG (max 10 MB)</span>
                      <button
                        type="button"
                        disabled={busy || !officeFile.acad_council}
                        className="btn btn-outline btn-sm"
                        style={{ height: 34, padding: '0 14px' }}
                        onClick={() => handleOfficeUpload('acad_council', 'Academic Council', acadRemarks)}
                      >
                        Upload File
                      </button>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop: 12, borderTop: '1px solid #f1f5f9' }}>
                  <div className="action-row">
                    <button type="button" disabled={busy} className="btn btn-success btn-sm" onClick={() => runAction({ action: 'parallel_approve', office: 'acad_council', remarks: acadRemarks, acad_reference_no: acadRef }, 'Confirm Academic Council approval?')}>Approve</button>
                    <button type="button" disabled={busy} className="btn btn-warning btn-sm" onClick={() => runAction({ action: 'parallel_return', office: 'acad_council', remarks: acadRemarks, acad_reference_no: acadRef })}>Return</button>
                    <button type="button" disabled={busy} className="btn btn-danger btn-sm" onClick={() => runAction({ action: 'parallel_disapprove', office: 'acad_council', remarks: acadRemarks, acad_reference_no: acadRef }, 'Disapprove at Academic Council?')}>Disapprove</button>
                  </div>
                  {app.acad_council_status === 'approved' && (
                    <button type="button" disabled={busy} className="btn btn-outline btn-sm" onClick={() => runAction({ action: 'parallel_revert', office: 'acad_council', remarks: acadRemarks }, 'Undo Academic Council approval and set back to Pending?')}>Undo Approval</button>
                  )}
                </div>
              </div>
              )}

              {user?.role !== 'acad_council' && (
              <div style={{ border: '1px solid #e2e8f0', borderLeft: '4px solid var(--maroon)', borderRadius: 12, padding: 20, background: '#fff' }}>
                <div className="card-header" style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid #f1f5f9' }}>
                  <div>
                    <h2 style={{ fontSize: 15.5, color: 'var(--navy)' }}>IAS (International Affairs Services)</h2>
                    <div className="muted" style={{ fontSize: 11.5, marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
                      <span><strong>Forwarded:</strong> {formatDateTime(app.ias_forwarded_at)}</span>
                      <span><strong>Last update:</strong> {formatDateTime(app.ias_updated_at)}</span>
                    </div>
                  </div>
                  <span className={`badge ${statusBadgeClass(app.ias_status)}`}>{statusLabel(app.ias_status)}</span>
                </div>
                {app.ias_remarks && (
                  <div style={{ padding: '8px 12px', marginBottom: 14, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12.5, color: '#334155' }}>
                    <strong>Latest Remarks:</strong> {app.ias_remarks}
                  </div>
                )}
                <div className="form-grid" style={{ alignItems: 'start', gap: 16, marginBottom: 14 }}>
                  <div style={{ display: 'grid', gap: 10 }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Reference / Transmittal #</label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input type="text" value={iasRef} onChange={(e) => setIasRef(e.target.value)} placeholder="e.g., IAS-2026-088" style={{ flex: 1, minWidth: 0 }} />
                        <button type="button" disabled={busy} className="btn btn-outline btn-sm" style={{ flexShrink: 0, height: 38, padding: '0 12px' }} onClick={() => runAction({ action: 'parallel_update_ref', office: 'ias', ias_reference_no: iasRef })}>Save Ref</button>
                      </div>
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>IAS Remarks</label>
                      <input type="text" value={iasRemarks} onChange={(e) => setIasRemarks(e.target.value)} placeholder="Enter decision note..." />
                    </div>
                  </div>
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f8fafc', border: '1px dashed #cbd5e1', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label style={{ margin: 0 }}>Upload Attachment / Signed Clearance <span className="muted" style={{ fontWeight: 500 }}>(optional)</span></label>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.gif"
                      onChange={(e) => setOfficeFile((p) => ({ ...p, ias: e.target.files?.[0] || null }))}
                      style={{ width: '100%', minWidth: 0, height: 38, padding: '6px 10px' }}
                    />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <span className="muted" style={{ fontSize: 11 }}>PDF, PNG, JPG (max 10 MB)</span>
                      <button
                        type="button"
                        disabled={busy || !officeFile.ias}
                        className="btn btn-outline btn-sm"
                        style={{ height: 34, padding: '0 14px' }}
                        onClick={() => handleOfficeUpload('ias', 'IAS', iasRemarks)}
                      >
                        Upload File
                      </button>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop: 12, borderTop: '1px solid #f1f5f9' }}>
                  <div className="action-row">
                    <button type="button" disabled={busy} className="btn btn-success btn-sm" onClick={() => runAction({ action: 'parallel_approve', office: 'ias', remarks: iasRemarks, ias_reference_no: iasRef }, 'Confirm IAS approval?')}>Approve</button>
                    <button type="button" disabled={busy} className="btn btn-warning btn-sm" onClick={() => runAction({ action: 'parallel_return', office: 'ias', remarks: iasRemarks, ias_reference_no: iasRef })}>Return</button>
                    <button type="button" disabled={busy} className="btn btn-danger btn-sm" onClick={() => runAction({ action: 'parallel_disapprove', office: 'ias', remarks: iasRemarks, ias_reference_no: iasRef }, 'Disapprove at IAS?')}>Disapprove</button>
                  </div>
                  {app.ias_status === 'approved' && (
                    <button type="button" disabled={busy} className="btn btn-outline btn-sm" onClick={() => runAction({ action: 'parallel_revert', office: 'ias', remarks: iasRemarks }, 'Undo IAS approval and set back to Pending?')}>Undo Approval</button>
                  )}
                </div>
              </div>
              )}
            </div>
          </>
        ) : stage === 'bot' ? (
          <>
            <p className="muted" style={{ marginTop: 0 }}>Both Academic Council and IAS approved. Once <strong>BOT</strong> approves, proceed to <strong>Purchasing of Travel Requirements</strong>.</p>
            <div className="form-group">
              <label>BOT Resolution / Remarks</label>
              <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g., BOT Resolution No. 2026-XX" />
            </div>
            <div className="form-group">
              <label>Upload BOT Resolution / Signed Document (optional)</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.gif"
                  onChange={(e) => setOfficeFile((p) => ({ ...p, bot: e.target.files?.[0] || null }))}
                  style={{ flex: '1 1 200px', minWidth: 0 }}
                />
                <button
                  type="button"
                  disabled={busy || !officeFile.bot}
                  className="btn btn-outline btn-sm"
                  onClick={() => handleOfficeUpload('bot', 'BOT', remarks)}
                >
                  Upload File
                </button>
              </div>
            </div>
            <div className="action-row">
              <button type="button" disabled={busy} className="btn btn-success" onClick={() => runAction({ action: 'bot_approve', remarks }, 'Confirm BOT approval and proceed to Purchasing?')}>BOT Approve → Proceed to Purchasing</button>
              <button type="button" disabled={busy} className="btn btn-warning" onClick={() => runAction({ action: 'bot_return', remarks })}>Return for Revision</button>
              <button type="button" disabled={busy} className="btn btn-danger" onClick={() => runAction({ action: 'bot_disapprove', remarks }, 'Mark as Disapproved by BOT?')}>Disapprove</button>
            </div>
          </>
        ) : stage === 'purchasing' ? (
          <>
            <p className="muted" style={{ marginTop: 0 }}>BOT approved. Track procurement of tickets, hotel, and travel requirements to complete this application.</p>
            <div className="form-group">
              <label>Purchasing Notes</label>
              <input type="text" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g., PR/PO reference or airfare booked" />
            </div>
            <button type="button" disabled={busy} className="btn btn-success" onClick={() => runAction({ action: 'purchasing_done', remarks }, 'Confirm Purchasing is complete and mark this application as Completed?')}>
              Mark Purchasing Complete → Complete Application
            </button>
          </>
        ) : (
          <div>
            <div className="alert alert-success">
              <strong>Completed!</strong> This application cleared all stages including Academic Council, IAS, BOT, and Purchasing of Travel Requirements.
            </div>
            <h3 style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--navy)' }}>Post-Travel / Re-Entry Plan Follow-Up</h3>
            <div className="form-grid">
              <div className="form-group">
                <label>Post-Travel Report Status</label>
                <select value={postStatus} onChange={(e) => setPostStatus(e.target.value)}>
                  <option value="not_due">Not Due Yet</option>
                  <option value="pending">Pending Post-Travel Report</option>
                  <option value="submitted">Submitted</option>
                  <option value="cleared">Cleared / Liquidated</option>
                </select>
              </div>
              <div className="form-group">
                <label>Follow-Up Notes</label>
                <input type="text" value={postNotes} onChange={(e) => setPostNotes(e.target.value)} placeholder="e.g., Re-Entry Plan & receipts received" />
              </div>
            </div>
            <button type="button" disabled={busy} className="btn btn-primary btn-sm" onClick={() => runAction({ action: 'post_travel_update', post_travel_status: postStatus, post_travel_notes: postNotes })}>
              Save Post-Travel Status
            </button>
          </div>
        )}
      </div>

      {/* Details */}
      <div className="card">
        <div className="card-header card-header-divided">
          <div>
            <h2>Application Details</h2>
            <div className="card-subtitle">Travel summary, office references, and applicant contact</div>
          </div>
          <span className="folder-chip">{app.tracking_code}</span>
        </div>
        <div className="detail-tiles">
          <div className="detail-tile"><span>Destination</span><strong>{app.destination}</strong></div>
          <div className="detail-tile"><span>Travel Dates</span><strong>{formatDate(app.start_date)} – {formatDate(app.end_date)}</strong></div>
          <div className="detail-tile"><span>Estimated Budget</span><strong>₱{Number(app.estimated_budget || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong></div>
          <div className="detail-tile"><span>Funding Source</span><strong>{app.funding_source || '—'}</strong></div>
          <div className="detail-tile"><span>Event Title</span><strong>{app.event_title || '—'}</strong></div>
          <div className="detail-tile"><span>Applicant Email</span><strong>{app.applicant_email || '—'}</strong></div>
          <div className="detail-tile"><span>Acad Council Ref #</span><strong>{app.acad_reference_no || '—'}</strong></div>
          <div className="detail-tile"><span>IAS Ref #</span><strong>{app.ias_reference_no || '—'}</strong></div>
          <div className="detail-tile"><span>Letter Received</span><strong>{formatDateTime(app.letter_received_at)}</strong></div>
          <div className="detail-tile"><span>Letter Approved</span><strong>{formatDateTime(app.letter_approved_at)}</strong></div>
          <div className="detail-tile"><span>Post-Travel Status</span><strong>{statusLabel(app.post_travel_status || 'not_due')}</strong></div>
        </div>
        <div className="purpose-box">
          <span>Purpose of Travel</span>
          <p>{app.purpose}</p>
        </div>
      </div>

      {/* Letter & Decision Attachments (CSDB, Staff, Admin) */}
      <div className="card">
        <div className="card-header card-header-divided">
          <div>
            <h2>Letter &amp; Decision Attachments</h2>
            <div className="card-subtitle">
              Upload signed approvals, returned letters, or feedback files for this application (PDF or image).
            </div>
          </div>
          <span className="badge badge-gray">{letterUpdates.length} {letterUpdates.length === 1 ? 'file' : 'files'}</span>
        </div>

        {canUploadLetterUpdate && (
          <form onSubmit={handleLetterUpload} className="no-print" style={{ marginBottom: 14, padding: '14px 16px', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 10 }}>
            <div className="form-grid" style={{ gap: '10px 14px' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Attachment Type *</label>
                <select value={letterStatus} onChange={(e) => setLetterStatus(e.target.value)} style={{ height: 38 }}>
                  <option value="verified">Approved / Signed Letter</option>
                  <option value="needs_revision">Needs Revision / Returned Letter</option>
                  <option value="pending">General Status Update</option>
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>File (PDF / Image) *</label>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.gif"
                  onChange={(e) => setLetterFile(e.target.files?.[0] || null)}
                  required
                  style={{ height: 38, padding: '6px 10px' }}
                />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 10 }}>
              <div className="form-group" style={{ flex: '1 1 260px', minWidth: 0, marginBottom: 0 }}>
                <label>Remarks / Note <span className="muted" style={{ fontWeight: 500 }}>(optional)</span></label>
                <input
                  type="text"
                  value={letterNote}
                  onChange={(e) => setLetterNote(e.target.value)}
                  placeholder="e.g., Signed CSDB endorsement or items to revise"
                  style={{ height: 38 }}
                />
              </div>
              <button type="submit" disabled={busy} className="btn btn-primary btn-sm" style={{ height: 38, padding: '0 16px', flexShrink: 0 }}>
                Upload Letter Update
              </button>
            </div>
          </form>
        )}

        {letterUpdates.length === 0 ? (
          <div className="empty-state" style={{ padding: '14px 12px', fontSize: 12.5 }}>No letter updates uploaded yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {letterUpdates.map((doc) => (
              <div key={doc.id} className="req-file-row" style={{ marginTop: 0 }}>
                <div>
                  {isPreviewable(doc) ? (
                    <button type="button" className="file-preview-link" onClick={() => openPreview(doc)}>
                      <strong>{doc.original_filename}</strong>
                    </button>
                  ) : (
                    <a href={downloadDocumentUrl(doc.id)}><strong>{doc.original_filename}</strong></a>
                  )}
                  <span className="muted"> ({formatBytes(doc.file_size)} &bull; uploaded by <strong style={{ textTransform: 'uppercase' }}>{doc.uploaded_by_type}</strong> &bull; {formatDateTime(doc.uploaded_at)})</span>
                  <div style={{ marginTop: 3, fontSize: 12 }}>
                    <span className={`badge ${doc.doc_status === 'verified' ? 'badge-green' : doc.doc_status === 'needs_revision' ? 'badge-orange' : 'badge-gray'}`} style={{ marginRight: 6 }}>
                      {doc.doc_status === 'verified' ? 'Approved Letter' : doc.doc_status === 'needs_revision' ? 'Needs Revision' : 'Update'}
                    </span>
                    {doc.review_note && <span className="muted">{doc.review_note}</span>}
                  </div>
                </div>
                <div className="action-row no-print">
                  <a href={downloadDocumentUrl(doc.id)} className="btn btn-outline btn-sm">Download</a>
                  {['admin', 'staff'].includes(user?.role) && (
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteDocument(doc)}>Delete</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Requirements Checklist — shown only starting at Step 4 (IELO) after CSDB approves */}
      {(app.csdb_status === 'approved' || ['ielo', 'parallel_review', 'bot', 'purchasing', 'completed'].includes(app.current_stage)) && (
      <div className="card">
        <div className="card-header card-header-divided">
          <div>
            <h2>Uploaded Requirements Checklist</h2>
            <div className="card-subtitle" style={{ marginTop: 4 }}>
              Compiled folder:{' '}
              <span className="folder-chip">uploads/{app.tracking_code} - {app.applicant_name}/</span>
            </div>
          </div>
          <div className="action-row no-print">
            <span className={`badge ${allUploaded ? 'badge-green' : 'badge-amber'}`}>
              {uploadedReqCount}/{requiredItems.length} Uploaded
            </span>
            {documents.length > 0 && (
              allUploaded ? (
                <a href={downloadZipUrl(app.id)} className="btn btn-primary btn-sm">Download All (ZIP)</a>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled
                  title={`Complete all required documents first (${uploadedReqCount}/${requiredItems.length} uploaded)`}
                >
                  Download ZIP ({uploadedReqCount}/{requiredItems.length})
                </button>
              )
            )}
          </div>
        </div>

        {groups.map((group) => (
          <div key={group.id} style={{ marginBottom: 20 }}>
            <div className="req-group-head">
              <h3>{group.title}</h3>
              <div className="muted" style={{ fontSize: 12 }}>{group.subtitle}</div>
            </div>
            {group.items.map((req) => {
              const uploaded = docsByKey[req.key] || [];
              const badgeCode = String(req.code || '•').replace(/\.$/, '');
              const isVerified = uploaded.some((d) => d.doc_status === 'verified');
              const needsRev = uploaded.some((d) => d.doc_status === 'needs_revision');
              return (
                <div
                  key={req.key}
                  className={`req-item ${uploaded.length > 0 ? 'is-uploaded' : ''}`}
                  style={{
                    ...(req.indent ? { marginLeft: 32, borderLeft: '3px solid var(--maroon-border)' } : {}),
                    ...(isVerified ? { borderColor: '#6ee7b7', background: '#f0fdf4' } : {}),
                    ...(needsRev ? { borderColor: '#fb923c', background: '#fff7ed' } : {}),
                  }}
                >
                  <div className="req-item-head">
                    <div className="req-item-left">
                      <span className={`req-code-circle ${uploaded.length > 0 ? 'is-done' : ''}`}>{badgeCode}</span>
                      <div>
                        <div className="req-item-title">
                          <strong>{req.label}</strong>
                          <span className={`badge ${req.required ? 'badge-amber' : 'badge-gray'}`}>{req.required ? 'Required' : 'Optional'}</span>
                        </div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {req.desc}{' '}
                          {req.link && <a href={req.link} target="_blank" rel="noreferrer">{req.link} ↗</a>}
                        </div>
                      </div>
                    </div>
                    <span className={`badge ${isVerified ? 'badge-green' : needsRev ? 'badge-orange' : uploaded.length > 0 ? 'badge-blue' : 'badge-gray'}`}>
                      {isVerified
                        ? '✓ Verified'
                        : needsRev
                          ? 'Needs Revision'
                          : uploaded.length > 0
                            ? `${uploaded.length} file(s)`
                            : 'Missing'}
                    </span>
                  </div>

                  {uploaded.map((doc) => {
                    const docVerified = doc.doc_status === 'verified';
                    const docNeedsRev = doc.doc_status === 'needs_revision';
                    return (
                    <div key={doc.id} className="req-file-row">
                      <div>
                        {isPreviewable(doc) ? (
                          <button
                            type="button"
                            className="file-preview-link"
                            onClick={() => openPreview(doc)}
                          >
                            <strong>{doc.original_filename}</strong>
                          </button>
                        ) : (
                          <a href={downloadDocumentUrl(doc.id)}><strong>{doc.original_filename}</strong></a>
                        )}
                        <span className="muted"> ({formatBytes(doc.file_size)} &bull; by {doc.uploaded_by_type} &bull; {formatDateTime(doc.uploaded_at)})</span>
                        {doc.review_note && (
                          <div style={{ fontSize: 12, color: docVerified ? '#047857' : docNeedsRev ? '#c2410c' : 'var(--text)', marginTop: 2 }}>
                            <strong>Reviewer note:</strong> {doc.review_note}
                          </div>
                        )}
                      </div>
                      <div className="action-row no-print">
                        {(uploaded.length > 1 || !docVerified) && (
                          <span className={`badge ${statusBadgeClass(doc.doc_status)}`}>
                            {docVerified ? '✓ Verified' : statusLabel(doc.doc_status)}
                          </span>
                        )}
                        <a href={downloadDocumentUrl(doc.id)} className="btn btn-outline btn-sm">Download</a>
                        {!docVerified && (
                          <button type="button" className="btn btn-success btn-sm" onClick={() => openReviewModal(doc, 'verified')}>Verify</button>
                        )}
                        <button type="button" className="btn btn-warning btn-sm" onClick={() => openReviewModal(doc, 'needs_revision')}>Needs Revision</button>
                        {['admin', 'staff'].includes(user?.role) && (
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteDocument(doc)}>Delete</button>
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

        <div className="no-print">
          <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '16px 0' }} />
          <h3 style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--navy)' }}>Staff / Admin Assisted Upload</h3>
          <form onSubmit={handleUpload} className="filter-bar">
            <select value={uploadKey} onChange={(e) => setUploadKey(e.target.value)} style={{ flex: '1 1 260px', minWidth: 0 }}>
              {groups.map((group) => (
                <optgroup key={group.id} label={group.title}>
                  {group.items.map((r) => (
                    <option key={r.key} value={r.key}>{r.indent ? '↳ ' : ''}{r.code} {r.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.txt,.png,.jpg,.jpeg,.webp,.gif" onChange={(e) => setUploadFile(e.target.files?.[0] || null)} required style={{ flex: '1 1 200px', minWidth: 0 }} />
            <button type="submit" disabled={busy} className="btn btn-primary btn-sm">Upload File</button>
          </form>
          <div className="form-hint">
            Allowed: PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP, GIF (max 10 MB). <strong>If uploading a photo, please make sure it is clear, well-lit, and fully readable.</strong>
          </div>
        </div>
      </div>
      )}

      {/* Print-only Sign-off Grid */}
      <div className="print-only card">
        <h2 style={{ margin: '0 0 14px', fontSize: 14 }}>Routing &amp; Approval Sign-Off</h2>
        <div className="signoff-grid">
          {['LOI Review', 'CSDB Assessment', 'IELO Verification', 'Academic Council', 'IAS', 'BOT Resolution', 'Purchasing Office'].map((label) => (
            <div key={label} className="signoff-box">
              <div className="signoff-line" />
              <strong>{label}</strong>
              <span>Signature &amp; Date</span>
            </div>
          ))}
        </div>
      </div>

      {/* History */}
      <div className="card no-print">
        <div className="card-header"><h2>Process History &amp; Logs</h2></div>
        {logs.length === 0 ? (
          <div className="empty-state">No activity recorded yet.</div>
        ) : (
          <div className="timeline">
            {logs.map((log) => (
              <div key={log.id} className="timeline-item">
                <div className="timeline-head">
                  <strong>{log.action}</strong>
                  <span className="badge badge-gray">{stageLabel(log.stage)}</span>
                  <span className="timeline-meta">by {log.actor_name} &bull; {formatDateTime(log.created_at)}</span>
                </div>
                {log.remarks && <div className="timeline-remarks">{log.remarks}</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Styled Document Review Note Modal */}
      {reviewModal && (
        <div className="preview-backdrop" onClick={() => setReviewModal(null)}>
          <div className="preview-modal" style={{ width: 'min(480px, 100%)' }} onClick={(e) => e.stopPropagation()}>
            <div className="preview-modal-head" style={{ borderTop: `3px solid ${reviewModal.status === 'verified' ? 'var(--green)' : '#d97706'}` }}>
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: 'block', fontSize: 15, color: 'var(--navy)' }}>
                  {reviewModal.status === 'verified' ? 'Verify Document' : 'Mark as Needs Revision'}
                </strong>
                <span className="muted" style={{ fontSize: 12, display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {reviewModal.doc.original_filename}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setReviewModal(null)}
                title="Close"
                aria-label="Close"
                style={{ padding: '6px 9px' }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <form onSubmit={submitDocReview} style={{ padding: 20 }}>
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label htmlFor="review_note_input">
                  Reviewer Note <span className="muted" style={{ fontWeight: 500 }}>(Optional)</span>
                </label>
                <textarea
                  id="review_note_input"
                  value={reviewModal.note}
                  onChange={(e) => setReviewModal((m) => ({ ...m, note: e.target.value }))}
                  placeholder={
                    reviewModal.status === 'verified'
                      ? 'Add an optional remark (leave blank if none)...'
                      : 'Explain what the applicant needs to fix or re-upload...'
                  }
                  autoFocus
                  style={{ minHeight: 96 }}
                />
              </div>
              <div className="action-row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setReviewModal(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={`btn btn-sm ${reviewModal.status === 'verified' ? 'btn-success' : 'btn-warning'}`}
                >
                  {busy
                    ? 'Saving...'
                    : reviewModal.status === 'verified'
                      ? 'Confirm Verify'
                      : 'Save Needs Revision'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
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
                {isImageDoc(previewDoc) && (
                  <div className="zoom-controls">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} title="Zoom out">−</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setZoom(1)} title="Reset zoom">{Math.round(zoom * 100)}%</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))} title="Zoom in">+</button>
                  </div>
                )}
                <a
                  href={isOfficeDoc(previewDoc) && previewOfficeUrl ? previewOfficeUrl : previewDocumentUrl(previewDoc.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  Open Tab↗
                </a>
                <a
                  href={downloadDocumentUrl(previewDoc.id)}
                  className="btn btn-primary btn-sm"
                  title="Download"
                  aria-label="Download"
                  style={{ padding: '6px 9px' }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" y1="15" x2="12" y2="3" />
                  </svg>
                </a>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setPreviewDoc(null)}
                  title="Close"
                  aria-label="Close"
                  style={{ padding: '6px 9px' }}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>
            <div
              className="preview-modal-body"
              onWheel={(e) => {
                if (!isImageDoc(previewDoc)) return;
                e.preventDefault();
                setZoom((z) => {
                  const next = e.deltaY < 0 ? z + 0.15 : z - 0.15;
                  return Math.max(0.5, Math.min(4, +next.toFixed(2)));
                });
              }}
            >
              {isImageDoc(previewDoc) ? (
                <img
                  src={previewDocumentUrl(previewDoc.id)}
                  alt={previewDoc.original_filename}
                  onClick={() => setZoom((z) => (z === 1 ? 1.75 : 1))}
                  style={{
                    transform: `scale(${zoom})`,
                    transformOrigin: 'top center',
                    cursor: zoom > 1 ? 'zoom-out' : 'zoom-in',
                    transition: 'transform .12s ease',
                  }}
                />
              ) : isOfficeDoc(previewDoc) ? (
                previewLoading ? (
                  <div style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>Loading document preview...</div>
                ) : previewError ? (
                  <div style={{ padding: 40, textAlign: 'center', color: '#b91c1c' }}>
                    {previewError}
                    <div style={{ marginTop: 12 }}>
                      <a href={downloadDocumentUrl(previewDoc.id)} className="btn btn-primary btn-sm">Download File</a>
                    </div>
                  </div>
                ) : (
                  <iframe src={previewOfficeUrl} title={previewDoc.original_filename} />
                )
              ) : (
                <iframe src={previewDocumentUrl(previewDoc.id)} title={previewDoc.original_filename} />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Application Modal */}
      {editModal && (
        <div className="preview-backdrop" onClick={() => !editSaving && setEditModal(null)}>
          <div
            className="preview-modal"
            style={{ maxWidth: 680, maxHeight: '90vh', borderTop: '4px solid var(--maroon)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="preview-modal-head" style={{ background: '#fff', padding: '14px 20px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <strong style={{ fontSize: 15, color: 'var(--navy)' }}>Edit Application Details</strong>
                <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{app.tracking_code}</span>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setEditModal(null)}
                disabled={editSaving}
                title="Close"
                aria-label="Close"
                style={{ padding: '6px 9px', flexShrink: 0 }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <form onSubmit={submitEdit} style={{ padding: '18px 20px 20px', overflowY: 'auto', display: 'grid', gap: 12 }}>
              <div className="form-grid">
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Applicant Name *</label>
                  <input type="text" required value={editModal.applicant_name} onChange={(e) => setEditModal((m) => ({ ...m, applicant_name: e.target.value }))} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Applicant Email *</label>
                  <input type="email" required value={editModal.applicant_email} onChange={(e) => setEditModal((m) => ({ ...m, applicant_email: e.target.value }))} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Department / Office (BSC) *</label>
                  <input type="text" required value={editModal.department} onChange={(e) => setEditModal((m) => ({ ...m, department: e.target.value }))} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Position / Designation</label>
                  <input type="text" value={editModal.position} onChange={(e) => setEditModal((m) => ({ ...m, position: e.target.value }))} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Destination (Country / City) *</label>
                  <input type="text" required value={editModal.destination} onChange={(e) => setEditModal((m) => ({ ...m, destination: e.target.value }))} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Conference / Event Title *</label>
                  <input type="text" required value={editModal.event_title} onChange={(e) => setEditModal((m) => ({ ...m, event_title: e.target.value }))} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Date of Departure *</label>
                  <input type="date" required value={editModal.start_date} onChange={(e) => setEditModal((m) => ({ ...m, start_date: e.target.value }))} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Date of Return *</label>
                  <input type="date" required value={editModal.end_date} onChange={(e) => setEditModal((m) => ({ ...m, end_date: e.target.value }))} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Estimated Budget (PHP)</label>
                  <input type="number" min="0" step="0.01" value={editModal.estimated_budget} onChange={(e) => setEditModal((m) => ({ ...m, estimated_budget: e.target.value }))} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Funding Source</label>
                  <input type="text" value={editModal.funding_source} onChange={(e) => setEditModal((m) => ({ ...m, funding_source: e.target.value }))} />
                </div>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Date &amp; Time Letter Received</label>
                <input type="datetime-local" value={editModal.letter_received_at} onChange={(e) => setEditModal((m) => ({ ...m, letter_received_at: e.target.value }))} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Purpose of Travel *</label>
                <textarea rows={3} required value={editModal.purpose} onChange={(e) => setEditModal((m) => ({ ...m, purpose: e.target.value }))} />
              </div>
              <div className="action-row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditModal(null)} disabled={editSaving}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={editSaving}>
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {confirmModal && (
        <div className="preview-backdrop" onClick={() => !busy && setConfirmModal(null)}>
          <div
            className="preview-modal"
            style={{
              maxWidth: 440,
              borderTop: `4px solid ${
                confirmModal.tone === 'danger'
                  ? 'var(--red)'
                  : confirmModal.tone === 'warning'
                    ? '#d97706'
                    : confirmModal.tone === 'success'
                      ? 'var(--green)'
                      : 'var(--maroon)'
              }`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="preview-modal-head" style={{ background: '#fff', padding: '14px 18px' }}>
              <strong style={{ fontSize: 15, color: 'var(--navy)' }}>{confirmModal.title}</strong>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setConfirmModal(null)}
                disabled={busy}
                aria-label="Close"
                style={{ padding: '5px 8px' }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
            <div style={{ padding: '18px 20px 20px' }}>
              <p style={{ margin: '0 0 18px', fontSize: 13.5, lineHeight: 1.55, color: '#334155' }}>
                {confirmModal.message}
              </p>
              <div className="action-row" style={{ justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={busy}
                  onClick={() => setConfirmModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${
                    confirmModal.tone === 'danger'
                      ? 'btn-danger'
                      : confirmModal.tone === 'warning'
                        ? 'btn-warning'
                        : confirmModal.tone === 'success'
                          ? 'btn-success'
                          : 'btn-primary'
                  }`}
                  disabled={busy}
                  onClick={async () => {
                    const fn = confirmModal.onConfirm;
                    setConfirmModal(null);
                    await fn();
                  }}
                >
                  {confirmModal.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
