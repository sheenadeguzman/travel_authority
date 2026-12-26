import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api.js';
import { formatDateTime, stageLabel, statusBadgeClass, statusLabel } from '../constants.js';

const DEFAULT_SUBJECT = 'Notice of Pending Requirements: Foreign Travel Authority ({tracking_code})';
const DEFAULT_BODY = `Dear {name},

Greetings from the Office of Internationalization and External Linkages (IELO), Batanes State College.

This is to respectfully inform you regarding the status of your Foreign Travel Authority application for {destination}, which is currently at the {stage} stage.

To proceed with the evaluation and endorsement of your request, please log in to the Applicant Portal using your tracking code and registered email address to review your requirements checklist and upload any pending or revised documents.

Should you have any questions or require assistance, you may reply to this email or visit the IELO Office during regular office hours.

Thank you for your prompt attention and cooperation.

Respectfully,
Office of Internationalization and External Linkages (IELO)
Batanes State College`;

const GUIDE_SUBJECT = 'How to Access & Submit Requirements — Travel Authority Portal ({tracking_code})';
const GUIDE_BODY = `Hello {name},

Greetings from Batanes State College — Office of Internationalization and External Linkages (IELO)!

Below is your step-by-step guide on how to access the Foreign Travel Authority Applicant Portal and submit your requirements for {destination}:

STEP 1: OPEN THE APPLICANT PORTAL
Click this link in your browser (phone or computer):
{portal_link}

STEP 2: VERIFY YOUR APPLICATION
In the "Verify Your Application" box, enter:
- Tracking Code: {tracking_code}
- Registered Email: (use the exact email address where you received this notice)
Then click "Verify & Check Status".

STEP 3: CHECK YOUR PROGRESS & CHECKLIST
Once verified, you will see three tabs:
- Progress Tracker — shows your current stage ({stage}) and approval status.
- Assessment Reqs — list of required travel assessment documents.
- IAS Submission — documents required for CHED-IAS submission.

STEP 4: UPLOAD YOUR REQUIREMENTS
1. Under "Upload Travel Requirements", select the Requirement Type from the dropdown.
2. Click "Choose File" and select your document.
   - Accepted formats: PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP, GIF
   - Maximum file size: 10 MB per file
3. Click "Upload Requirement".
4. Repeat until all required items are uploaded.

UNDERSTANDING YOUR DOCUMENT STATUS
- Gray "Pending" — no file uploaded yet
- Teal "Uploaded" — file received by the system
- Purple "For Review" — waiting for IELO staff verification
- Orange "Needs Revision" — please check the reviewer note and upload an updated file
- Green "✓ Verified" — approved and complete

If you need assistance or need to update your registered email address, please reply to this email or contact the IELO Office.

Thank you!`;

const USER_DEFAULT_SUBJECT = 'Account Access & Internal Notice — BSC Travel Authority System';
const USER_DEFAULT_BODY = `Dear {name},

Greetings from the Office of Internationalization and External Linkages (IELO), Batanes State College.

This is to inform you regarding your access to the Foreign Travel Authority System for {office} ({role}).

HOW TO ACCESS YOUR ACCOUNT:
1. Open the system login page: {login_url}
2. Enter your username: {username}
3. Enter your temporary password: {temp_password}

FIRST-TIME LOGIN REMINDER:
Upon your first sign-in, the system will automatically require you to set a new personal password to secure your account. Please make sure your email address in Settings is up to date so you can receive OTP recovery codes if you ever forget your password.

Once logged in, you may review any pending applications or updates assigned to your office.

Thank you for your continued cooperation.

Respectfully,
Office of Internationalization and External Linkages (IELO)
Batanes State College`;

const EMAIL_TEMPLATES = [
  { id: 'notice', label: 'Requirements Notice', subject: DEFAULT_SUBJECT, body: DEFAULT_BODY },
  { id: 'guide', label: 'How to Use Portal (Step-by-Step)', subject: GUIDE_SUBJECT, body: GUIDE_BODY },
];

const USER_TEMPLATES = [
  { id: 'office_notice', label: 'Office Notice', subject: USER_DEFAULT_SUBJECT, body: USER_DEFAULT_BODY },
];

const PERSONALIZE_TOKENS = ['{name}', '{tracking_code}', '{destination}', '{stage}', '{portal_link}'];
const USER_TOKENS = ['{name}', '{username}', '{role}', '{office}', '{login_url}', '{temp_password}'];

const USER_CATEGORIES = [
  { id: 'all', label: 'All Users', filter: () => true },
  { id: 'reviewers', label: 'Reviewers', filter: (u) => ['csdb', 'acad_council', 'ias', 'bot'].includes(u.role) },
  { id: 'staff_admin', label: 'Staff & Admin', filter: (u) => ['staff', 'admin'].includes(u.role) },
];

const ROLE_DISPLAY = {
  admin: 'Administrator',
  staff: 'IELO Staff',
  csdb: 'CSDB Reviewer',
  acad_council: 'Academic Council',
  ias: 'IAS Reviewer',
  bot: 'BOT Reviewer',
};

const CATEGORIES = [
  { id: 'all', label: 'All Applicants', filter: () => true },
  { id: 'for_requirements', label: 'For Requirements', filter: (a) => a.overall_status === 'for_requirements' },
  { id: 'for_verification', label: 'For Verification', filter: (a) => a.overall_status === 'for_verification' },
  { id: 'ready_revision', label: 'Ready / Revision', filter: (a) => ['ready_to_forward', 'for_revision'].includes(a.overall_status) },
];

export default function Messages() {
  const [mode, setMode] = useState('applicants'); // 'applicants' | 'users'
  const [apps, setApps] = useState([]);
  const [systemUsers, setSystemUsers] = useState([]);
  const [history, setHistory] = useState([]);
  const [category, setCategory] = useState('all');
  const [userCategory, setUserCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [templates, setTemplates] = useState(EMAIL_TEMPLATES);
  const [userTemplates, setUserTemplates] = useState(USER_TEMPLATES);
  const [activeTplId, setActiveTplId] = useState('notice');
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [message, setMessage] = useState(DEFAULT_BODY);
  const [savingTpl, setSavingTpl] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null);
  const bodyRef = useRef(null);

  async function loadData(selectAllInitial = false) {
    try {
      const [appRows, userRows, histRows, savedTemplates] = await Promise.all([
        apiFetch('/api/applications'),
        apiFetch('/api/messages/users').catch(() => []),
        apiFetch('/api/messages/history'),
        apiFetch('/api/messages/templates').catch(() => []),
      ]);
      const list = appRows || [];
      setApps(list);
      setSystemUsers(userRows || []);
      setHistory(histRows || []);

      if (Array.isArray(savedTemplates) && savedTemplates.length > 0) {
        const byKey = {};
        for (const t of savedTemplates) byKey[t.template_key] = t;
        const merged = EMAIL_TEMPLATES.map((def) =>
          byKey[def.id]
            ? { ...def, label: byKey[def.id].label || def.label, subject: byKey[def.id].subject, body: byKey[def.id].body }
            : def
        );
        setTemplates(merged);
        const mergedUsers = USER_TEMPLATES.map((def) =>
          byKey[def.id]
            ? { ...def, label: byKey[def.id].label || def.label, subject: byKey[def.id].subject, body: byKey[def.id].body }
            : def
        );
        setUserTemplates(mergedUsers);
        if (selectAllInitial) {
          const initialTpl = merged.find((t) => t.id === 'notice') || merged[0];
          if (initialTpl) {
            setSubject(initialTpl.subject);
            setMessage(initialTpl.body);
          }
        }
      }

      if (selectAllInitial) {
        setSelectedIds(list.filter((a) => a.applicant_email).map((a) => a.id));
        setSelectedUserIds((userRows || []).filter((u) => u.email).map((u) => u.id));
      }
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    }
  }

  useEffect(() => {
    loadData(true);
  }, []);

  useEffect(() => {
    if (!flash || flash.type === 'error') return;
    const timer = setTimeout(() => setFlash(null), 5000);
    return () => clearTimeout(timer);
  }, [flash]);

  const categoryApps = useMemo(() => {
    const cat = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];
    return apps.filter(cat.filter);
  }, [apps, category]);

  const visibleApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categoryApps;
    return categoryApps.filter(
      (a) =>
        String(a.applicant_name || '').toLowerCase().includes(q) ||
        String(a.applicant_email || '').toLowerCase().includes(q) ||
        String(a.tracking_code || '').toLowerCase().includes(q) ||
        String(a.department || '').toLowerCase().includes(q) ||
        String(a.destination || '').toLowerCase().includes(q)
    );
  }, [categoryApps, search]);

  function handleCategoryChange(nextCatId) {
    setCategory(nextCatId);
    const cat = CATEGORIES.find((c) => c.id === nextCatId) || CATEGORIES[0];
    setSelectedIds(apps.filter(cat.filter).filter((a) => a.applicant_email).map((a) => a.id));
  }

  function toggleId(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const allVisibleSelected =
    visibleApps.length > 0 && visibleApps.every((a) => selectedIds.includes(a.id));

  function toggleClearOrAll() {
    if (selectedIds.length > 0 && allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleApps.filter((a) => a.applicant_email).map((a) => a.id));
    }
  }

  function insertToken(token) {
    const el = bodyRef.current;
    if (!el) {
      setMessage((m) => `${m}${token}`);
      return;
    }
    const start = el.selectionStart ?? message.length;
    const end = el.selectionEnd ?? message.length;
    const next = message.slice(0, start) + token + message.slice(end);
    setMessage(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  }

  const visibleUsers = useMemo(() => {
    const cat = USER_CATEGORIES.find((c) => c.id === userCategory) || USER_CATEGORIES[0];
    const base = systemUsers.filter(cat.filter);
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (u) =>
        String(u.full_name || '').toLowerCase().includes(q) ||
        String(u.username || '').toLowerCase().includes(q) ||
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.office || '').toLowerCase().includes(q) ||
        String(u.role || '').toLowerCase().includes(q)
    );
  }, [systemUsers, userCategory, search]);

  function handleModeChange(nextMode) {
    setMode(nextMode);
    setSearch('');
    setFlash(null);
    if (nextMode === 'users') {
      const tpl = userTemplates[0] || USER_TEMPLATES[0];
      setActiveTplId(tpl.id);
      setSubject(tpl.subject);
      setMessage(tpl.body);
    } else {
      const tpl = templates.find((t) => t.id === 'notice') || templates[0];
      setActiveTplId(tpl.id);
      setSubject(tpl.subject);
      setMessage(tpl.body);
    }
  }

  function handleUserCategoryChange(nextCatId) {
    setUserCategory(nextCatId);
    const cat = USER_CATEGORIES.find((c) => c.id === nextCatId) || USER_CATEGORIES[0];
    setSelectedUserIds(systemUsers.filter(cat.filter).filter((u) => u.email).map((u) => u.id));
  }

  function toggleUserId(id) {
    setSelectedUserIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const allVisibleUsersSelected =
    visibleUsers.length > 0 && visibleUsers.every((u) => selectedUserIds.includes(u.id));

  function toggleClearOrAllUsers() {
    if (selectedUserIds.length > 0 && allVisibleUsersSelected) {
      setSelectedUserIds([]);
    } else {
      setSelectedUserIds(visibleUsers.filter((u) => u.email).map((u) => u.id));
    }
  }

  function resetDefault() {
    if (mode === 'users') {
      const def = USER_TEMPLATES.find((t) => t.id === activeTplId) || USER_TEMPLATES[0];
      setSubject(def.subject);
      setMessage(def.body);
    } else {
      const def = EMAIL_TEMPLATES.find((t) => t.id === activeTplId) || EMAIL_TEMPLATES[0];
      setSubject(def.subject);
      setMessage(def.body);
    }
  }

  async function handleSaveTemplate() {
    const list = mode === 'users' ? userTemplates : templates;
    const defaults = mode === 'users' ? USER_TEMPLATES : EMAIL_TEMPLATES;
    const current = list.find((t) => t.id === activeTplId) || defaults[0];
    if (!subject.trim() || !message.trim()) {
      setFlash({ type: 'error', text: 'Please enter both subject and message body before saving.' });
      return;
    }
    setSavingTpl(true);
    setFlash(null);
    try {
      const res = await apiFetch(`/api/messages/templates/${encodeURIComponent(current.id)}`, {
        method: 'PUT',
        body: {
          label: current.label,
          subject: subject.trim(),
          body: message.trim(),
        },
      });
      const updater = (prev) =>
        prev.map((t) =>
          t.id === current.id ? { ...t, subject: subject.trim(), body: message.trim() } : t
        );
      if (mode === 'users') setUserTemplates(updater);
      else setTemplates(updater);
      setFlash({ type: 'success', text: res.message || 'Template saved!' });
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    } finally {
      setSavingTpl(false);
    }
  }

  async function handleSend(e) {
    e.preventDefault();
    const activeIds = mode === 'users' ? selectedUserIds : selectedIds;
    if (activeIds.length === 0 || !subject.trim() || !message.trim()) return;
    setBusy(true);
    setFlash(null);
    try {
      const res = mode === 'users'
        ? await apiFetch('/api/messages/send-users', {
            method: 'POST',
            body: {
              user_ids: activeIds,
              subject: subject.trim(),
              message: message.trim(),
            },
          })
        : await apiFetch('/api/messages/send', {
            method: 'POST',
            body: {
              application_ids: activeIds,
              subject: subject.trim(),
              message: message.trim(),
            },
          });
      setFlash({ type: res.sent ? 'success' : 'info', text: res.message });
      await loadData(false);
    } catch (err) {
      setFlash({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {flash && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            right: 22,
            bottom: 22,
            zIndex: 1200,
            maxWidth: 360,
            minWidth: 260,
            padding: '13px 16px',
            borderRadius: 12,
            background: '#ffffff',
            border: `1px solid ${flash.type === 'success' ? '#86efac' : flash.type === 'error' ? '#fca5a5' : '#93c5fd'}`,
            borderLeft: `4px solid ${flash.type === 'success' ? '#16a34a' : flash.type === 'error' ? '#dc2626' : '#2563eb'}`,
            boxShadow: '0 12px 30px rgba(15, 23, 42, 0.16)',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
          }}
        >
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: '50%',
              flexShrink: 0,
              display: 'grid',
              placeItems: 'center',
              fontSize: 12,
              fontWeight: 800,
              color: '#ffffff',
              background: flash.type === 'success' ? '#16a34a' : flash.type === 'error' ? '#dc2626' : '#2563eb',
            }}
          >
            {flash.type === 'success' ? '✓' : flash.type === 'error' ? '!' : 'i'}
          </span>
          <div style={{ flex: 1, fontSize: 13, fontWeight: 600, color: '#0f172a', lineHeight: 1.45 }}>
            {flash.text}
          </div>
          <button
            type="button"
            onClick={() => setFlash(null)}
            aria-label="Close notification"
            style={{
              border: 'none',
              background: 'transparent',
              color: '#64748b',
              fontSize: 16,
              lineHeight: 1,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            ×
          </button>
        </div>
      )}

      <div className="dispatch-grid">
        {/* Left: Dispatch Hub */}
        <div className="card card-accent-top" style={{ padding: 20 }}>
          <div style={{ marginBottom: 16 }}>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: 'var(--maroon)', display: 'flex', alignItems: 'center', gap: 8, letterSpacing: '.02em', textTransform: 'uppercase' }}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <polyline points="22,6 12,13 2,6" />
              </svg>
              <span>Email &amp; Advisory Dispatch Hub</span>
            </h2>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>
              Type and send custom emails and portal notifications directly to Travel Authority applicants.
            </div>
          </div>

          <form onSubmit={handleSend}>
            {/* Step 1: Clean Segmented Mode Switch + Subtitle */}
            <div
              style={{
                display: 'inline-flex',
                background: '#f1f5f9',
                borderRadius: 10,
                padding: 4,
                gap: 4,
                marginBottom: 16,
                border: '1px solid #e2e8f0',
              }}
            >
              <button
                type="button"
                onClick={() => handleModeChange('applicants')}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  padding: '7px 14px',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: mode === 'applicants' ? '#ffffff' : 'transparent',
                  color: mode === 'applicants' ? 'var(--maroon)' : '#475569',
                  boxShadow: mode === 'applicants' ? '0 1px 3px rgba(15, 23, 42, 0.12)' : 'none',
                  transition: 'all .15s ease',
                }}
              >
                Applicants ({apps.length})
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('users')}
                style={{
                  border: 'none',
                  borderRadius: 7,
                  padding: '7px 14px',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: mode === 'users' ? '#ffffff' : 'transparent',
                  color: mode === 'users' ? 'var(--maroon)' : '#475569',
                  boxShadow: mode === 'users' ? '0 1px 3px rgba(15, 23, 42, 0.12)' : 'none',
                  transition: 'all .15s ease',
                }}
              >
                System Users / Offices ({systemUsers.length})
              </button>
            </div>

            {/* Step 2: Category Filter Pills */}
            <div style={{ marginBottom: 16, paddingBottom: 14, borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em', color: '#64748b', marginBottom: 8 }}>
                Recipient Category
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {mode === 'applicants' ? (
                  CATEGORIES.map((cat) => {
                    const count = apps.filter(cat.filter).length;
                    const active = category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleCategoryChange(cat.id)}
                        style={{
                          padding: '6px 12px',
                          fontSize: 12,
                          fontWeight: active ? 700 : 600,
                          borderRadius: 999,
                          cursor: 'pointer',
                          border: active ? '1px solid var(--maroon)' : '1px solid #e2e8f0',
                          background: active ? '#fdf2f4' : '#f8fafc',
                          color: active ? 'var(--maroon)' : '#475569',
                        }}
                      >
                        {cat.label} <span style={{ opacity: 0.75 }}>({count})</span>
                      </button>
                    );
                  })
                ) : (
                  USER_CATEGORIES.map((cat) => {
                    const count = systemUsers.filter(cat.filter).length;
                    const active = userCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleUserCategoryChange(cat.id)}
                        style={{
                          padding: '6px 12px',
                          fontSize: 12,
                          fontWeight: active ? 700 : 600,
                          borderRadius: 999,
                          cursor: 'pointer',
                          border: active ? '1px solid var(--maroon)' : '1px solid #e2e8f0',
                          background: active ? '#fdf2f4' : '#f8fafc',
                          color: active ? 'var(--maroon)' : '#475569',
                        }}
                      >
                        {cat.label} <span style={{ opacity: 0.75 }}>({count})</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Step 3: Email Template + Save / Reset */}
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <div style={{ flex: '1 1 240px', minWidth: 200 }}>
                <label htmlFor="dispatch_template" style={{ display: 'block', textTransform: 'uppercase', fontSize: 10.5, fontWeight: 800, letterSpacing: '.05em', color: '#64748b', marginBottom: 6 }}>
                  Email Template
                </label>
                <select
                  id="dispatch_template"
                  value={activeTplId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    const list = mode === 'users' ? userTemplates : templates;
                    const tpl = list.find((t) => t.id === nextId);
                    if (tpl) {
                      setActiveTplId(tpl.id);
                      setSubject(tpl.subject);
                      setMessage(tpl.body);
                    }
                  }}
                  style={{ fontWeight: 600 }}
                >
                  {(mode === 'users' ? userTemplates : templates).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>{tpl.label}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={handleSaveTemplate}
                  disabled={savingTpl}
                  className="btn btn-success btn-sm"
                  style={{ padding: '8px 14px', fontSize: 12, fontWeight: 700 }}
                >
                  {savingTpl ? 'Saving...' : 'Save Template'}
                </button>
                <button
                  type="button"
                  onClick={resetDefault}
                  className="btn btn-outline btn-sm"
                  style={{ padding: '8px 12px', fontSize: 12 }}
                >
                  Reset Default
                </button>
              </div>
            </div>

            {/* Subject Line */}
            <div className="form-group">
              <label htmlFor="dispatch_subject" style={{ textTransform: 'uppercase', fontSize: 10.5, letterSpacing: '.05em', color: '#64748b' }}>
                Email Subject Line
              </label>
              <input
                id="dispatch_subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                style={{ fontWeight: 600 }}
              />
            </div>

            {/* Message Body + Personalize Tokens */}
            <div className="form-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                <label htmlFor="dispatch_body" style={{ margin: 0, textTransform: 'uppercase', fontSize: 10.5, letterSpacing: '.05em', color: '#64748b' }}>
                  Message Body
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                  <span className="muted" style={{ fontSize: 11, marginRight: 2 }}>Insert:</span>
                  {(mode === 'users' ? USER_TOKENS : PERSONALIZE_TOKENS).map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => insertToken(tok)}
                      style={{
                        padding: '2px 7px',
                        borderRadius: 5,
                        border: '1px solid #cbd5e1',
                        background: '#f8fafc',
                        color: 'var(--navy)',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                        fontFamily: 'monospace',
                      }}
                    >
                      {tok}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                ref={bodyRef}
                id="dispatch_body"
                rows={9}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
                style={{ lineHeight: 1.55 }}
              />
            </div>

            {/* Target Queue Checklist */}
            <div style={{ marginTop: 6, marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em', color: '#475569' }}>
                  Target Queue ({mode === 'users' ? `${selectedUserIds.length} of ${visibleUsers.length}` : `${selectedIds.length} of ${visibleApps.length}`} selected)
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: '1 1 220px', justifyContent: 'flex-end' }}>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search recipient..."
                    style={{ flex: '1 1 160px', minWidth: 0, maxWidth: 220, padding: '6px 10px', fontSize: 12 }}
                  />
                  <button
                    type="button"
                    onClick={mode === 'users' ? toggleClearOrAllUsers : toggleClearOrAll}
                    className="btn btn-sm"
                    style={{ background: '#fef3c7', border: '1px solid #fcd34d', color: '#92400e', fontWeight: 700, padding: '5px 11px' }}
                  >
                    {mode === 'users'
                      ? (selectedUserIds.length > 0 && allVisibleUsersSelected ? 'Clear All' : 'Select All')
                      : (selectedIds.length > 0 && allVisibleSelected ? 'Clear All' : 'Select All')}
                  </button>
                </div>
              </div>

              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  maxHeight: 270,
                  overflowY: 'auto',
                  background: '#fff',
                }}
              >
                {mode === 'users' ? (
                  visibleUsers.length === 0 ? (
                    <div className="empty-state" style={{ padding: 24 }}>No matching users in this category.</div>
                  ) : (
                    visibleUsers.map((u, idx) => {
                      const checked = selectedUserIds.includes(u.id);
                      const hasEmail = Boolean(u.email);
                      return (
                        <label
                          key={u.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '6px 11px',
                            padding: '10px 14px',
                            borderBottom: idx === visibleUsers.length - 1 ? 'none' : '1px solid var(--border)',
                            cursor: hasEmail ? 'pointer' : 'not-allowed',
                            background: checked ? '#fdf8f8' : '#fff',
                            opacity: hasEmail ? 1 : 0.6,
                            margin: 0,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!hasEmail}
                            onChange={() => toggleUserId(u.id)}
                            style={{ width: 16, height: 16, accentColor: 'var(--maroon)', flexShrink: 0 }}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--navy)' }}>{u.full_name}</div>
                            <div className="muted" style={{ fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {u.email || 'No email on file'}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <span className="badge badge-indigo" style={{ fontSize: 10, textTransform: 'uppercase' }}>
                              {ROLE_DISPLAY[u.role] || u.role}
                            </span>
                            <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                              @{u.username} &bull; {u.office}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )
                ) : visibleApps.length === 0 ? (
                  <div className="empty-state" style={{ padding: 24 }}>No matching recipients in this category.</div>
                ) : (
                  visibleApps.map((a, idx) => {
                    const checked = selectedIds.includes(a.id);
                    const hasEmail = Boolean(a.applicant_email);
                    return (
                      <label
                        key={a.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '6px 11px',
                          padding: '10px 14px',
                          borderBottom: idx === visibleApps.length - 1 ? 'none' : '1px solid var(--border)',
                          cursor: hasEmail ? 'pointer' : 'not-allowed',
                          background: checked ? '#fdf8f8' : '#fff',
                          opacity: hasEmail ? 1 : 0.6,
                          margin: 0,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!hasEmail}
                          onChange={() => toggleId(a.id)}
                          style={{ width: 16, height: 16, accentColor: 'var(--maroon)', flexShrink: 0 }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--navy)' }}>{a.applicant_name}</div>
                          <div className="muted" style={{ fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {a.applicant_email || 'No email on file'}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <span className={`badge ${statusBadgeClass(a.overall_status)}`} style={{ fontSize: 10, textTransform: 'uppercase' }}>
                            {statusLabel(a.overall_status)}
                          </span>
                          <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                            {a.tracking_code} &bull; {stageLabel(a.current_stage)}
                          </div>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={busy || (mode === 'users' ? selectedUserIds.length : selectedIds.length) === 0}
              style={{
                width: '100%',
                justifyContent: 'center',
                padding: '12px 16px',
                fontWeight: 800,
                letterSpacing: '.03em',
                textTransform: 'uppercase',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
              <span>
                {busy
                  ? 'Sending Messages...'
                  : (() => {
                      const count = mode === 'users' ? selectedUserIds.length : selectedIds.length;
                      return `Send Email Message to ${count} ${mode === 'users' ? 'User' : 'Recipient'}${count === 1 ? '' : 's'}`;
                    })()}
              </span>
            </button>
          </form>
        </div>

        {/* Right: Sent History */}
        <div className="card" style={{ padding: 20 }}>
          <div style={{ marginBottom: 14, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--maroon)', textTransform: 'uppercase', letterSpacing: '.02em' }}>
              Sent Messages &amp; Log
            </h2>
            <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
              Recent manual dispatches and automatic reminders.
            </div>
          </div>

          {history.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 12px' }}>No messages or reminders sent yet.</div>
          ) : (
            <div className="log-list" style={{ maxHeight: 620, overflowY: 'auto' }}>
              {history.map((item) => (
                <div key={item.id} className="log-item">
                  <div className="log-head">
                    <strong>{item.action}</strong>
                    {item.tracking_code && (
                      <Link to={`/applications/${item.application_id}`} className="badge badge-gray" style={{ textDecoration: 'none' }}>
                        {item.tracking_code}
                      </Link>
                    )}
                  </div>
                  {item.applicant_name && (
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--navy)', marginTop: 2 }}>
                      {item.applicant_name}
                    </div>
                  )}
                  <div className="muted" style={{ fontSize: 11 }}>
                    by {item.actor_name} &bull; {formatDateTime(item.created_at)}
                  </div>
                  {item.remarks && <div className="log-remarks">{item.remarks}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
