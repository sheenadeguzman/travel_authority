import React, { useEffect, useState } from 'react';

const DISMISS_KEY = 'ta_install_dismissed';

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [visible, setVisible] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    // Already running as installed app (standalone)
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    if (isStandalone) return;
    if (sessionStorage.getItem(DISMISS_KEY) === '1') return;

    const ua = window.navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isSafari = isIos && /safari/.test(ua) && !/crios|fxios|edgios/.test(ua);
    if (isSafari) {
      setShowIosHint(true);
      setVisible(true);
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowIosHint(false);
      setVisible(true);
    };

    const onInstalled = () => {
      setVisible(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  function handleDismiss() {
    sessionStorage.setItem(DISMISS_KEY, '1');
    setVisible(false);
  }

  async function handleInstall() {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setVisible(false);
      }
      setDeferredPrompt(null);
    } finally {
      setInstalling(false);
    }
  }

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Install Travel Authority App"
      style={{
        position: 'fixed',
        right: 20,
        bottom: 20,
        zIndex: 1150,
        width: 'min(330px, calc(100vw - 32px))',
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderTop: '3px solid #6b0f1a',
        borderRadius: 14,
        boxShadow: '0 16px 36px rgba(15, 23, 42, 0.18)',
        padding: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
        <img
          src="/bsc-logo.png"
          alt="BSC Logo"
          style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'contain', background: '#fdf2f4', padding: 4, flexShrink: 0 }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 13.5, color: '#0f172a', lineHeight: 1.25 }}>
            Install Travel Authority
          </div>
          <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
            {showIosHint
              ? 'Tap Share → "Add to Home Screen"'
              : 'Quick access & offline sync support'}
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          style={{
            border: 'none',
            background: 'transparent',
            color: '#94a3b8',
            fontSize: 18,
            lineHeight: 1,
            cursor: 'pointer',
            padding: 2,
          }}
        >
          ×
        </button>
      </div>

      {!showIosHint && (
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleDismiss}
            style={{ padding: '6px 12px' }}
          >
            Not now
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleInstall}
            disabled={installing}
            style={{ padding: '6px 14px', fontWeight: 700 }}
          >
            {installing ? 'Installing...' : 'Install'}
          </button>
        </div>
      )}
    </div>
  );
}
