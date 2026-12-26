import React, { useEffect } from 'react';

export default function Toast({ message, type = 'info', onClose, autoHideMs = 5000 }) {
  useEffect(() => {
    if (!message || type === 'error') return;
    const timer = setTimeout(() => onClose?.(), autoHideMs);
    return () => clearTimeout(timer);
  }, [message, type, autoHideMs, onClose]);

  if (!message) return null;

  const palette =
    type === 'success'
      ? { border: '#86efac', accent: '#16a34a', icon: '✓' }
      : type === 'error'
        ? { border: '#fca5a5', accent: '#dc2626', icon: '!' }
        : { border: '#93c5fd', accent: '#2563eb', icon: 'i' };

  return (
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
        border: `1px solid ${palette.border}`,
        borderLeft: `4px solid ${palette.accent}`,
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
          background: palette.accent,
        }}
      >
        {palette.icon}
      </span>
      <div style={{ flex: 1, fontSize: 13, fontWeight: 600, color: '#0f172a', lineHeight: 1.45 }}>
        {message}
      </div>
      <button
        type="button"
        onClick={onClose}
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
  );
}
