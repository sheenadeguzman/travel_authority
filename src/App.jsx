import React, { useState, useEffect, useCallback } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import {
  apiFetch,
  getToken,
  clearToken,
  touchActivity,
  isSessionIdle,
  IDLE_TIMEOUT_MS,
} from './api.js';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Applications from './pages/Applications.jsx';
import NewApplication from './pages/NewApplication.jsx';
import ApplicationView from './pages/ApplicationView.jsx';
import ApplicantPortal from './pages/ApplicantPortal.jsx';
import Users from './pages/Users.jsx';
import Messages from './pages/Messages.jsx';
import Requirements from './pages/Requirements.jsx';
import Settings from './pages/Settings.jsx';
import Logs from './pages/Logs.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const handleLogout = useCallback(
    (reason = '') => {
      clearToken();
      setUser(null);
      if (reason === 'idle') {
        navigate('/login?reason=idle', { replace: true });
      }
    },
    [navigate]
  );

  // Initial auth check — always forces Login first if no active/non-idle token
  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    if (isSessionIdle()) {
      clearToken();
      setUser(null);
      setLoading(false);
      navigate('/login?reason=idle', { replace: true });
      return;
    }
    apiFetch('/api/auth/me')
      .then((data) => {
        touchActivity();
        setUser(data.user);
      })
      .catch(() => {
        clearToken();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [navigate]);

  // 30-minute inactivity auto-logout watcher
  useEffect(() => {
    if (!user) return;

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    let lastWrite = 0;

    const onActivity = () => {
      const now = Date.now();
      if (now - lastWrite > 5000) {
        touchActivity();
        lastWrite = now;
      }
    };

    events.forEach((evt) => window.addEventListener(evt, onActivity, { passive: true }));
    touchActivity();

    const interval = setInterval(() => {
      if (isSessionIdle()) {
        handleLogout('idle');
      }
    }, Math.min(30000, IDLE_TIMEOUT_MS));

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, onActivity));
      clearInterval(interval);
    };
  }, [user, handleLogout]);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: '#64748b' }}>
        Loading Travel Authority Flow...
      </div>
    );
  }

  if (user?.must_change_password) {
    return (
      <ChangePassword
        user={user}
        onChanged={(updatedUser) => {
          setUser(updatedUser);
          navigate('/', { replace: true });
        }}
        onLogout={() => handleLogout()}
      />
    );
  }

  return (
    <Routes>
      <Route path="/portal" element={<ApplicantPortal />} />
      <Route
        path="/login"
        element={user ? <Navigate to="/" replace /> : <Login onLogin={setUser} />}
      />
      <Route
        path="/register"
        element={user ? <Navigate to="/" replace /> : <Register onLogin={setUser} />}
      />

      <Route
        element={
          user ? (
            <Layout user={user} onLogout={() => handleLogout()} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route path="/applications" element={<Applications user={user} />} />
        <Route
          path="/applications/new"
          element={['csdb', 'acad_council', 'ias', 'bot'].includes(user?.role) ? <Navigate to="/applications" replace /> : <NewApplication />}
        />
        <Route path="/applications/:id" element={<ApplicationView user={user} />} />
        <Route
          path="/messages"
          element={['csdb', 'acad_council', 'ias', 'bot'].includes(user?.role) ? <Navigate to="/" replace /> : <Messages />}
        />
        <Route
          path="/users"
          element={user?.role === 'admin' ? <Users currentUser={user} /> : <Navigate to="/" replace />}
        />
        <Route
          path="/requirements"
          element={user?.role === 'admin' ? <Requirements /> : <Navigate to="/" replace />}
        />
        <Route
          path="/settings"
          element={<Settings user={user} onUserUpdated={setUser} />}
        />
        <Route
          path="/logs"
          element={user?.role === 'admin' ? <Logs /> : <Navigate to="/" replace />}
        />
      </Route>

      <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace />} />
    </Routes>
  );
}
