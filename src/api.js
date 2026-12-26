const TOKEN_KEY = 'ta_auth_token';
const ACTIVITY_KEY = 'ta_last_activity';
const SYNC_QUEUE_KEY = 'ta_sync_queue';
const CACHED_USER_KEY = 'ta_cached_user';
const OFFLINE_AUTH_PREFIX = 'ta_offline_auth:';
export const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomSaltHex() {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Stores a salted SHA-256 verifier (never the plain password) so a returning user
 * can sign in while offline on the same device.
 */
export async function saveOfflineAuth(username, password, token, user) {
  try {
    if (!window.crypto?.subtle) return;
    const uname = String(username || '').trim().toLowerCase();
    if (!uname || !password || !token || !user) return;
    const salt = randomSaltHex();
    const hash = await sha256Hex(`${salt}:${uname}:${password}`);
    localStorage.setItem(
      `${OFFLINE_AUTH_PREFIX}${uname}`,
      JSON.stringify({ salt, hash, token, user, savedAt: Date.now() })
    );
  } catch {}
}

/**
 * Verifies username/password locally against the salted SHA-256 verifier saved
 * during the user's last online login on this device.
 */
export async function tryOfflineLogin(username, password) {
  if (!window.crypto?.subtle) {
    throw new Error("You're currently offline. Please connect to the internet to sign in.");
  }
  const uname = String(username || '').trim().toLowerCase();
  const raw = localStorage.getItem(`${OFFLINE_AUTH_PREFIX}${uname}`);
  if (!raw) {
    throw new Error('No offline login saved for this account on this device. Connect to the internet for your first sign-in.');
  }
  const record = JSON.parse(raw);
  const computed = await sha256Hex(`${record.salt}:${uname}:${password}`);
  if (computed !== record.hash) {
    throw new Error('Invalid username or password (offline mode).');
  }
  return { token: record.token, user: record.user, offline: true };
}

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  sessionStorage.setItem(TOKEN_KEY, token);
  touchActivity();
}

export function setCachedUser(user) {
  if (user) sessionStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
  else sessionStorage.removeItem(CACHED_USER_KEY);
}

export function getCachedUser() {
  try {
    const raw = sessionStorage.getItem(CACHED_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(ACTIVITY_KEY);
  sessionStorage.removeItem(CACHED_USER_KEY);
  // Also clear any legacy localStorage token from earlier versions
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ACTIVITY_KEY);
}

export function touchActivity() {
  sessionStorage.setItem(ACTIVITY_KEY, String(Date.now()));
}

export function isSessionIdle() {
  const last = Number(sessionStorage.getItem(ACTIVITY_KEY) || 0);
  if (!last) return true;
  return Date.now() - last >= IDLE_TIMEOUT_MS;
}

// Offline Sync Queue helpers
function readQueue() {
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeQueue(items) {
  localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent('ta-sync-changed', { detail: { pending: items.length } }));
}

export function getSyncQueueCount() {
  return readQueue().length;
}

function queueOfflineRequest(url, method, body) {
  const queue = readQueue();
  queue.push({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    url,
    method,
    body,
    queuedAt: new Date().toISOString(),
  });
  writeQueue(queue);
}

let isFlushing = false;

export async function flushSyncQueue() {
  if (isFlushing || !navigator.onLine) return { synced: 0, remaining: readQueue().length };
  const initial = readQueue();
  if (initial.length === 0) return { synced: 0, remaining: 0 };

  isFlushing = true;
  window.dispatchEvent(new CustomEvent('ta-sync-changed', { detail: { syncing: true, pending: initial.length } }));

  const token = getToken();
  const remaining = [];
  let synced = 0;

  for (const item of initial) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(item.url, {
        method: item.method,
        headers,
        body: item.body ? JSON.stringify(item.body) : undefined,
      });

      if (res.ok || (res.status >= 400 && res.status < 500)) {
        // Done or rejected by server validation — remove from queue
        if (res.ok) synced += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }

  writeQueue(remaining);
  isFlushing = false;
  window.dispatchEvent(
    new CustomEvent('ta-sync-changed', { detail: { syncing: false, synced, pending: remaining.length } })
  );
  return { synced, remaining: remaining.length };
}

export async function checkServerHealth() {
  if (!navigator.onLine) return false;
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function apiFetch(url, options = {}) {
  const token = getToken();
  const method = (options.method || 'GET').toUpperCase();
  const headers = { ...(options.headers || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const isFormData = options.body instanceof FormData;
  const isQueueable =
    !isFormData &&
    ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) &&
    !url.startsWith('/api/auth/');

  if (!isFormData && options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const isCacheableGet =
    method === 'GET' &&
    url.startsWith('/api/') &&
    !url.startsWith('/api/auth/') &&
    !url.startsWith('/api/health') &&
    !url.includes('/download') &&
    !url.includes('/preview-url') &&
    !url.includes('/zip') &&
    !url.includes('/export/');
  const cacheKey = isCacheableGet ? `ta_cache:${url}` : null;

  // Friendly message for auth actions when offline
  if (!navigator.onLine && url.startsWith('/api/auth/') && url !== '/api/auth/me') {
    throw new Error("You're currently offline. Please connect to the internet to continue.");
  }

  // If browser is offline and action is queueable JSON, save for auto-sync
  if (!navigator.onLine && isQueueable) {
    queueOfflineRequest(url, method, options.body);
    return {
      offlineQueued: true,
      message: 'Offline: change saved locally and will auto-sync when connected.',
    };
  }

  // If browser is offline and request is a cacheable GET, return last cached data
  if (!navigator.onLine && cacheKey) {
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) return JSON.parse(cached);
    } catch {}
  }

  try {
    const res = await fetch(url, {
      ...options,
      headers,
      body:
        !isFormData && options.body && typeof options.body !== 'string'
          ? JSON.stringify(options.body)
          : options.body,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && !url.startsWith('/api/auth/login') && !url.startsWith('/api/auth/register')) {
        clearToken();
        if (window.location.pathname !== '/login' && window.location.pathname !== '/portal') {
          window.location.replace('/login');
        }
      }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    if (cacheKey) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify(data));
      } catch {}
    }
    return data;
  } catch (err) {
    // Network drop during fetch — queue safely if JSON mutation, or serve cached GET
    if (err instanceof TypeError && isQueueable) {
      queueOfflineRequest(url, method, options.body);
      return {
        offlineQueued: true,
        message: 'Connection lost: change saved locally and will auto-sync when back online.',
      };
    }
    if (err instanceof TypeError && url.startsWith('/api/auth/') && url !== '/api/auth/me') {
      throw new Error("You're currently offline. Please connect to the internet to continue.");
    }
    if (err instanceof TypeError && cacheKey) {
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) return JSON.parse(cached);
      } catch {}
    }
    throw err;
  }
}

export async function uploadDocumentSmart({
  urlInit,
  urlConfirm,
  urlFallback,
  file,
  meta = {},
}) {
  if (!file) throw new Error('Please select a file.');
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('File too large. Maximum size is 10 MB.');
  }

  // Ask backend for a direct-to-Supabase signed upload URL (bypasses Vercel 4.5 MB limit)
  const init = await apiFetch(urlInit, {
    method: 'POST',
    body: {
      ...meta,
      filename: file.name,
      file_size: file.size,
      mime_type: file.type || 'application/octet-stream',
    },
  });

  if (init?.mode === 'direct' && init.signedUrl) {
    const uploadRes = await fetch(init.signedUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
      },
      body: file,
    });
    if (!uploadRes.ok) {
      const errText = await uploadRes.text().catch(() => '');
      throw new Error(`Direct upload failed (${uploadRes.status}). ${errText}`.trim());
    }
    return apiFetch(urlConfirm, {
      method: 'POST',
      body: {
        ...meta,
        original_filename: file.name,
        stored_path: init.path,
        file_size: file.size,
        mime_type: file.type || 'application/octet-stream',
      },
    });
  }

  // Fallback to traditional multipart FormData upload (e.g., local fallback mode)
  const fd = new FormData();
  for (const [k, v] of Object.entries(meta)) {
    if (v !== undefined && v !== null) fd.append(k, String(v));
  }
  fd.append('document', file);
  return apiFetch(urlFallback, { method: 'POST', body: fd });
}

export function downloadDocumentUrl(docId) {
  const token = getToken();
  return `/api/documents/${docId}/download?token=${encodeURIComponent(token || '')}`;
}

export function previewDocumentUrl(docId) {
  const token = getToken();
  return `/api/documents/${docId}/download?preview=1&token=${encodeURIComponent(token || '')}`;
}

export function downloadZipUrl(appId) {
  const token = getToken();
  return `/api/applications/${appId}/documents/zip?token=${encodeURIComponent(token || '')}`;
}

export function exportCsvUrl(paramsString = '') {
  const token = getToken();
  const sep = paramsString ? '&' : '';
  return `/api/applications/export/csv?${paramsString}${sep}token=${encodeURIComponent(token || '')}`;
}

export function exportExcelUrl(paramsString = '') {
  const token = getToken();
  const sep = paramsString ? '&' : '';
  return `/api/applications/export/excel?${paramsString}${sep}token=${encodeURIComponent(token || '')}`;
}

export function exportJsonUrl(paramsString = '') {
  const token = getToken();
  const sep = paramsString ? '&' : '';
  return `/api/applications/export/json?${paramsString}${sep}token=${encodeURIComponent(token || '')}`;
}
