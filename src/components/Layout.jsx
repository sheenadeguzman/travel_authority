import React, { useEffect, useState, useRef } from 'react';
import { NavLink, Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { apiFetch, checkServerHealth, flushSyncQueue, getSyncQueueCount } from '../api.js';

function pageHeading(pathname) {
  if (pathname === '/') return 'Dashboard';
  if (pathname === '/applications') return 'Travel Applications';
  if (pathname === '/applications/new') return 'New Application';
  if (pathname.startsWith('/applications/')) return 'Application Details';
  if (pathname === '/users') return 'User Management';
  if (pathname === '/messages') return 'Messages & Email';
  if (pathname === '/requirements') return 'Requirements Settings';
  if (pathname === '/settings') return 'Account Settings';
  if (pathname === '/logs') return 'Activity Logs';
  return 'Travel Authority';
}

export default function Layout({ user, onLogout }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [dbConnected, setDbConnected] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [pendingSync, setPendingSync] = useState(getSyncQueueCount());
  const [alerts, setAlerts] = useState({ acad: 0, ias: 0, ielo: 0 });
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const close = () => setSidebarOpen(false);
  const canGoBack = location.pathname !== '/';

  const verifyConnectionAndSync = async () => {
    const browserOnline = navigator.onLine;
    setIsOnline(browserOnline);
    if (!browserOnline) {
      setDbConnected(false);
      return;
    }
    const ok = await checkServerHealth();
    setDbConnected(ok);
    if (ok && getSyncQueueCount() > 0) {
      await flushSyncQueue();
    }
  };

  useEffect(() => {
    verifyConnectionAndSync();

    apiFetch('/api/dashboard')
      .then((d) =>
        setAlerts({
          acad: d.acadPending || 0,
          ias: d.iasPending || 0,
          ielo: d.stageCounts?.ielo || 0,
        })
      )
      .catch(() => {});
  }, [location.pathname]);

  useEffect(() => {
    const onOnline = () => verifyConnectionAndSync();
    const onOffline = () => {
      setIsOnline(false);
      setDbConnected(false);
    };
    const onSyncChange = (e) => {
      setSyncing(Boolean(e.detail?.syncing));
      setPendingSync(typeof e.detail?.pending === 'number' ? e.detail.pending : getSyncQueueCount());
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('ta-sync-changed', onSyncChange);
    const poll = setInterval(verifyConnectionAndSync, 20000);

      return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('ta-sync-changed', onSyncChange);
      clearInterval(poll);
    };
  }, []);

  const connected = isOnline && dbConnected;
  const statusClass = syncing ? 'is-syncing' : connected ? '' : 'is-offline';
  const statusText = syncing
    ? `Syncing (${pendingSync})...`
    : !isOnline
      ? (pendingSync > 0 ? `Offline (${pendingSync} pending)` : 'Offline')
      : !dbConnected
        ? 'DB Offline'
        : pendingSync > 0
          ? `Connected (${pendingSync} pending)`
          : 'Connected';

  useEffect(() => {
    const onDocClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const totalAlerts = alerts.acad + alerts.ias;

  const isReviewer = ['csdb', 'acad_council', 'ias', 'bot'].includes(user?.role);
  const queueLabel = 'Applications';
  const roleLabel =
    user?.role === 'admin'
      ? 'Administrator'
      : user?.role === 'csdb'
        ? 'CSDB Reviewer'
        : user?.role === 'acad_council'
          ? 'Academic Council'
          : user?.role === 'ias'
            ? 'IAS Reviewer'
            : user?.role === 'bot'
              ? 'BOT Reviewer'
              : 'Staff Officer';

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="sidebar-backdrop" onClick={close} aria-hidden="true" />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''} ${collapsed ? 'is-collapsed' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            <img src="/bsc-logo.png" alt="Batanes State College Seal" />
          </div>
          <div className="brand-text">
            <strong>Travel Authority</strong>
            <span>Batanes State College</span>
          </div>
          <button
            type="button"
            className="sidebar-collapse-icon"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              {collapsed ? <polyline points="9 18 15 12 9 6" /> : <polyline points="15 18 9 12 15 6" />}
            </svg>
          </button>
        </div>

        <nav className="sidebar-nav">
          <NavLink to="/" end title="Dashboard" onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></svg>
            <span>Dashboard</span>
          </NavLink>
          <NavLink to="/applications" end title={queueLabel} onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="8" y1="13" x2="16" y2="13" /><line x1="8" y1="17" x2="13" y2="17" /></svg>
            <span>{queueLabel}</span>
          </NavLink>
          {!isReviewer && (
            <>
              <NavLink to="/applications/new" title="New Application" onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9.5" /><line x1="12" y1="8" x2="12" y2="16" /><line x1="8" y1="12" x2="16" y2="12" /></svg>
                <span>New Application</span>
              </NavLink>
              <NavLink to="/messages" title="Message/Email" onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><polyline points="22,6 12,13 2,6" /></svg>
                <span>Message/Email</span>
              </NavLink>
            </>
          )}

          {user?.role === 'admin' && (
            <>
              <NavLink to="/users" title="Users" onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                <span>Users</span>
              </NavLink>
              <NavLink to="/requirements" title="Requirements" onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
                <span>Requirements</span>
              </NavLink>
              <NavLink to="/logs" title="Activity Logs" onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" /></svg>
                <span>Activity Logs</span>
              </NavLink>
            </>
          )}
          <NavLink to="/settings" title="Settings" onClick={close} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
            <span>Settings</span>
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <button type="button" onClick={onLogout} className="sidebar-signout" title="Sign out">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>
            <span>Sign out</span>
          </button>
          <div className="sidebar-tag">BSC &bull; IELO Portal</div>
        </div>
      </aside>

      <div className="main-wrap">
        <header className="topbar">
          <button type="button" className="menu-toggle" onClick={() => setSidebarOpen((v) => !v)} aria-label="Toggle menu">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>
          </button>
          {canGoBack && (
            <button
              type="button"
              className="btn btn-outline btn-sm topbar-back"
              onClick={() => navigate(-1)}
              title="Go back to previous page"
              style={{ flexShrink: 0 }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
              <span>Back</span>
            </button>
          )}
          <div className="topbar-title">
            <h1>{pageHeading(location.pathname)}</h1>
            <span className="topbar-sub">Office of Internationalization and External Linkages</span>
          </div>

          <div className="topbar-right">
            <button
              type="button"
              className={`status-pill ${statusClass}`}
              onClick={verifyConnectionAndSync}
              title={pendingSync > 0 ? 'Click to sync queued offline changes now' : 'Internet & database connection status'}
              style={{ cursor: 'pointer', fontFamily: 'inherit' }}
            >
              <span className="status-dot" />
              <span className="status-text">{statusText}</span>
            </button>

            {!isReviewer && (
            <div className="notif-wrap" ref={notifRef}>
              <button
                type="button"
                className="notif-btn"
                aria-label="Notifications"
                onClick={() => setNotifOpen((v) => !v)}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
                {totalAlerts > 0 && <span className="notif-badge">{totalAlerts}</span>}
              </button>

              {notifOpen && (
                <div className="notif-menu">
                  <div className="notif-menu-head">Action Needed</div>
                  <Link to="/applications?stage=parallel_review" className="notif-item" onClick={() => setNotifOpen(false)}>
                    <span>Academic Council pending</span>
                    <span className={`badge ${alerts.acad > 0 ? 'badge-amber' : 'badge-gray'}`}>{alerts.acad}</span>
                  </Link>
                  <Link to="/applications?stage=parallel_review" className="notif-item" onClick={() => setNotifOpen(false)}>
                    <span>IAS pending</span>
                    <span className={`badge ${alerts.ias > 0 ? 'badge-amber' : 'badge-gray'}`}>{alerts.ias}</span>
                  </Link>
                  <Link to="/applications?stage=ielo" className="notif-item" onClick={() => setNotifOpen(false)}>
                    <span>For requirements (IELO)</span>
                    <span className={`badge ${alerts.ielo > 0 ? 'badge-blue' : 'badge-gray'}`}>{alerts.ielo}</span>
                  </Link>
                </div>
              )}
            </div>
            )}

            <Link to="/settings" className="topbar-user" style={{ textDecoration: 'none' }} title="Account Settings">
              <div className="user-avatar">{(user?.full_name || 'U')[0].toUpperCase()}</div>
              <div className="topbar-user-meta">
                <strong>{user?.full_name}</strong>
                <span>{roleLabel}</span>
              </div>
            </Link>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>

        <footer className="app-footer">
          © Office of Internationalization and External Linkages, Batanes State College
          <span>Foreign Travel Authority Assessment System &bull; Basco, Batanes, Philippines</span>
        </footer>
      </div>
    </div>
  );
}
