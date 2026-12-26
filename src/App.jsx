import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import {
  apiFetch,
  getToken,
  clearToken,
  setCachedUser,
  getCachedUser,
  touchActivity,
  isSessionIdle,
  IDLE_TIMEOUT_MS,
} from './api.js';
import Layout from './components/Layout.jsx';
import InstallPrompt from './components/InstallPrompt.jsx';
import Login from './pages/Login.jsx';

const Register = lazy(() => import('./pages/Register.jsx'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword.jsx'));
const ChangePassword = lazy(() => import('./pages/ChangePassword.jsx'));
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Applications = lazy(() => import('./pages/Applications.jsx'));
const NewApplication = lazy(() => import('./pages/NewApplication.jsx'));
const ApplicationView = lazy(() => import('./pages/ApplicationView.jsx'));
const ApplicantPortal = lazy(() => import('./pages/ApplicantPortal.jsx'));
const Users = lazy(() => import('./pages/Users.jsx'));
const Messages = lazy(() => import('./pages/Messages.jsx'));
const Requirements = lazy(() => import('./pages/Requirements.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Logs = lazy(() => import('./pages/Logs.jsx'));

const PageFallback = (
  <div style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', color: '#64748b' }}>
    Loading...
  </div>
);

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
    if (!navigator.onLine) {
      const cached = getCachedUser();
      if (cached) {
        setUser(cached);
        setLoading(false);
        return;
      }
    }
    apiFetch('/api/auth/me')
      .then((data) => {
        touchActivity();
        setCachedUser(data.user);
        setUser(data.user);
      })
      .catch((err) => {
        // Only clear session if server rejected auth; keep cached user during network drop
        if (err instanceof TypeError || !navigator.onLine) {
          const cached = getCachedUser();
          if (cached) {
            setUser(cached);
            return;
          }
        }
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
      <Suspense fallback={PageFallback}>
        <ChangePassword
          user={user}
          onChanged={(updatedUser) => {
            setUser(updatedUser);
            navigate('/', { replace: true });
          }}
          onLogout={() => handleLogout()}
        />
      </Suspense>
    );
  }

  return (
    <>
    <Suspense fallback={PageFallback}>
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
        path="/forgot-password"
        element={user ? <Navigate to="/" replace /> : <ForgotPassword />}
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
    </Suspense>
    <InstallPrompt />
    </>
  );
}
