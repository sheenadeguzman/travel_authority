import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { ZipArchive } from 'archiver';
import QRCode from 'qrcode';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { pool, ensureSeedData } from './db.js';
import { sendNotificationEmail, portalUrlFor, loginUrl, appBaseUrl } from './mailer.js';
import {
  buildUniqueObjectPath,
  createSignedUploadUrl,
  createSignedReadUrl,
  uploadDocumentBuffer,
  downloadDocumentBuffer,
  removeDocuments,
  isSupabaseStorageConfigured,
  STORAGE_BUCKET,
} from './storage.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 5000);
const isProduction = process.env.NODE_ENV === 'production';
// In development, mix in a random boot key so restarting `npm run dev` returns to /login.
// In production, use JWT_SECRET directly so server restarts don't log everyone out.
const BOOT_ID = crypto.randomBytes(16).toString('hex');
if (isProduction && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable must be set in production.');
}
const JWT_SECRET = isProduction
  ? process.env.JWT_SECRET
  : `${process.env.JWT_SECRET || 'dev-travel-authority-secret'}:${BOOT_ID}`;
const ALLOWED_EXT = new Set([
  '.pdf', '.jpg', '.jpeg', '.png', '.webp', '.gif',
  '.doc', '.docx', '.xls', '.xlsx', '.csv', '.ppt', '.pptx', '.txt',
]);
const ALLOWED_EXT_LABEL = 'PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP, GIF';
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB (supported directly via Supabase signed upload URLs)

// Lightweight in-memory rate limiter (no external dependency)
const rateBuckets = new Map();
function createRateLimiter({ windowMs, max, message }) {
  return (req, res, next) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const entry = rateBuckets.get(key);
    if (!entry || now >= entry.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (entry.count >= max) {
      return res.status(429).json({ error: message || 'Too many requests. Please try again later.' });
    }
    entry.count += 1;
    return next();
  };
}
const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many login attempts. Please wait a few minutes and try again.',
});
const portalLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 60,
  message: 'Too many portal requests. Please wait a moment and try again.',
});
const forgotLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'Too many password reset requests. Please wait a few minutes and try again.',
});

const storage = multer.memoryStorage();

function sanitizeFolderName(name) {
  return String(name || 'application')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'application';
}

function sanitizeFileName(name) {
  return String(name || 'document')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/[^A-Za-z0-9\-_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90) || 'document';
}

async function prepareUploadObjectPath(appRow, reqKey, originalFilename) {
  const ext = path.extname(String(originalFilename || '')).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    throw new Error(`Invalid file type. Allowed: ${ALLOWED_EXT_LABEL}.`);
  }

  const appFolderName = sanitizeFolderName(`${appRow.tracking_code} - ${appRow.applicant_name}`);
  let groupFolder = '01 - Assessment Requirements';
  let reqInfo = null;

  if (reqKey === 'letter_update') {
    reqInfo = { group_id: 'letter_update', code: 'UPDATE', label: 'Letter_Update' };
    groupFolder = '00 - Letter Updates';
  } else {
    const [reqRows] = await pool.query(
      'SELECT group_id, code, label FROM requirement_items WHERE item_key = ? LIMIT 1',
      [reqKey]
    );
    reqInfo = reqRows[0] || null;
    if (reqRows[0]?.group_id === 'ias_submission') {
      groupFolder = '02 - IAS Submission';
    }
  }

  const baseName = reqInfo
    ? sanitizeFileName(`${reqInfo.code || ''}_${reqInfo.label}`)
    : sanitizeFileName(path.basename(originalFilename, ext));

  const folderPath = `${appFolderName}/${groupFolder}`;
  return buildUniqueObjectPath(folderPath, baseName, ext);
}

async function storeUploadedFile(appRow, reqKey, file) {
  const objectPath = await prepareUploadObjectPath(appRow, reqKey, file.originalname);
  await uploadDocumentBuffer({
    objectPath,
    buffer: file.buffer,
    contentType: file.mimetype,
  });
  return objectPath;
}

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      return cb(new Error(`Invalid file type. Allowed: ${ALLOWED_EXT_LABEL}.`));
    }
    cb(null, true);
  },
});

const app = express();
app.use(cors());
app.use(express.json());

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  if (req.query.token) return String(req.query.token);
  return null;
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

async function addLog(appId, user, stage, action, remarks = null, customActor = null) {
  await pool.query(
    `INSERT INTO application_logs (application_id, user_id, actor_name, stage, action, remarks)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [appId, user?.id ?? null, customActor ?? user?.full_name ?? 'Applicant', stage, action, remarks]
  );
}

async function generateTrackingCode() {
  const year = new Date().getFullYear();
  const prefix = `FTA-${year}-`;
  const [rows] = await pool.query(
    'SELECT tracking_code FROM applications WHERE tracking_code LIKE ? ORDER BY id DESC LIMIT 1',
    [`${prefix}%`]
  );
  let next = 1;
  if (rows.length > 0) {
    const m = String(rows[0].tracking_code).match(/(\d+)$/);
    if (m) next = Number(m[1]) + 1;
  }
  return `${prefix}${String(next).padStart(4, '0')}`;
}

async function getActiveRequirements() {
  const [rows] = await pool.query(
    'SELECT * FROM requirement_items WHERE is_active = TRUE ORDER BY sort_order ASC, id ASC'
  );
  return rows;
}

async function getRequirementLabel(itemKey) {
  const [rows] = await pool.query(
    'SELECT code, label FROM requirement_items WHERE item_key = ? LIMIT 1',
    [itemKey]
  );
  if (!rows[0]) return 'Other Supporting Document';
  return `${rows[0].code ? rows[0].code + ' ' : ''}${rows[0].label}`;
}

function csvCell(v) {
  const s = String(v ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

// Public active requirements checklist (used by Applicant Portal & Application View)
app.get('/api/requirements', async (_req, res) => {
  try {
    const rows = await getActiveRequirements();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Requirements CRUD
app.get('/api/admin/requirements', requireAuth, requireAdmin, async (_req, res) => {
  const [rows] = await pool.query('SELECT * FROM requirement_items ORDER BY sort_order ASC, id ASC');
  res.json(rows);
});

app.post('/api/admin/requirements', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { group_id, code = '', label, description = '', link_url = '', is_required = true, is_indented = false } = req.body;
    if (!label || !String(label).trim()) {
      return res.status(400).json({ error: 'Requirement label is required.' });
    }
    const gid = group_id === 'ias_submission' ? 'ias_submission' : 'general';
    const gtitle = gid === 'ias_submission'
      ? 'Documents to be Submitted to IAS (with Completed Form 15)'
      : 'Application for Foreign Travel Assessment Requirements';
    const slug = String(label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'req';
    const itemKey = `${slug}_${crypto.randomBytes(2).toString('hex')}`;
    const [[{ maxOrder }]] = await pool.query('SELECT COALESCE(MAX(sort_order), 0) AS "maxOrder" FROM requirement_items');

    await pool.query(
      `INSERT INTO requirement_items
        (item_key, group_id, group_title, code, label, description, link_url, is_required, is_indented, is_active, sort_order)
       VALUES (?,?,?,?,?,?,?,?,?,TRUE,?)`,
      [itemKey, gid, gtitle, String(code).trim(), String(label).trim(), String(description).trim() || null, String(link_url).trim() || null, Boolean(is_required), Boolean(is_indented), Number(maxOrder) + 10]
    );
    res.status(201).json({ message: 'Requirement added.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/admin/requirements/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { code, label, description, link_url, is_required, is_active } = req.body;
    const fields = [];
    const params = [];
    if (code !== undefined) { fields.push('code = ?'); params.push(String(code).trim()); }
    if (label !== undefined) { fields.push('label = ?'); params.push(String(label).trim()); }
    if (description !== undefined) { fields.push('description = ?'); params.push(String(description).trim() || null); }
    if (link_url !== undefined) { fields.push('link_url = ?'); params.push(String(link_url).trim() || null); }
    if (is_required !== undefined) { fields.push('is_required = ?'); params.push(Boolean(is_required)); }
    if (is_active !== undefined) { fields.push('is_active = ?'); params.push(Boolean(is_active)); }
    if (!fields.length) return res.status(400).json({ error: 'No fields to update.' });
    params.push(id);
    await pool.query(`UPDATE requirement_items SET ${fields.join(', ')} WHERE id = ?`, params);
    res.json({ message: 'Requirement updated.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Auth routes
app.post('/api/auth/login', loginLimiter, async (req, res) => {
  try {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    if (!username || !password) {
      return res.status(400).json({ error: 'Please enter username and password.' });
    }
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ? LIMIT 1', [username]);
    const user = rows[0];
    if (!user || !user.is_active) {
      return res.status(401).json({ error: 'Invalid credentials or inactive account.' });
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid username or password.' });

    const payload = {
      id: user.id,
      full_name: user.full_name,
      username: user.username,
      role: user.role,
      office: user.office,
      must_change_password: Boolean(user.must_change_password),
    };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
    res.json({ token, user: payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, full_name, username, email, role, office, must_change_password, is_active FROM users WHERE id = ? LIMIT 1',
      [req.user.id]
    );
    if (!rows[0] || !rows[0].is_active) {
      return res.status(401).json({ error: 'Account inactive.' });
    }
    const u = {
      id: rows[0].id,
      full_name: rows[0].full_name,
      username: rows[0].username,
      email: rows[0].email || '',
      role: rows[0].role,
      office: rows[0].office,
      must_change_password: Boolean(rows[0].must_change_password),
    };
    res.json({ user: u });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update own profile (name, username, email, office) — available to all roles
app.patch('/api/auth/profile', requireAuth, async (req, res) => {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const username = String(req.body.username || '').trim();
    const email = String(req.body.email || '').trim();
    const office = String(req.body.office || '').trim();

    if (!fullName || !username) {
      return res.status(400).json({ error: 'Full name and username are required.' });
    }
    if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
      return res.status(400).json({ error: 'Username may only contain letters, numbers, dots, underscores, or hyphens.' });
    }

    await pool.query(
      'UPDATE users SET full_name = ?, username = ?, email = ?, office = ? WHERE id = ?',
      [fullName, username, email || null, office || req.user.office || 'IELO', req.user.id]
    );

    const [[row]] = await pool.query(
      'SELECT id, full_name, username, email, role, office, must_change_password FROM users WHERE id = ? LIMIT 1',
      [req.user.id]
    );
    const payload = {
      id: row.id,
      full_name: row.full_name,
      username: row.username,
      email: row.email || '',
      role: row.role,
      office: row.office,
      must_change_password: Boolean(row.must_change_password),
    };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
    await addLog(null, payload, 'auth', 'Profile Updated', `Updated account settings (${username}).`);
    res.json({ token, user: payload, message: 'Account settings saved successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.code === '23505' ? 'That username is already taken.' : err.message });
  }
});

// Forgot Password — send 6-digit OTP via email
app.post('/api/auth/forgot-password', forgotLimiter, async (req, res) => {
  try {
    const identifier = String(req.body.identifier || '').trim();
    if (!identifier) {
      return res.status(400).json({ error: 'Please enter your username or registered email address.' });
    }

    const [rows] = await pool.query(
      `SELECT id, full_name, username, email, is_active
       FROM users
       WHERE (LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?))
       LIMIT 1`,
      [identifier, identifier]
    );
    const user = rows[0];
    const genericMsg = 'If an active account with a registered email matches, a 6-digit recovery OTP has been sent.';

    if (!user || !user.is_active || !user.email) {
      return res.json({ message: genericMsg });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = await bcrypt.hash(otp, 10);

    // Invalidate previous unused OTPs for this user
    await pool.query(
      `UPDATE password_resets SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL`,
      [user.id]
    );

    await pool.query(
      `INSERT INTO password_resets (user_id, otp_hash, expires_at)
       VALUES (?, ?, NOW() + INTERVAL '10 minutes')`,
      [user.id, otpHash]
    );

    const subject = 'Password Reset OTP — BSC Travel Authority System';
    const text = `Hello ${user.full_name},\n\nWe received a request to reset the password for your account (${user.username}).\n\nYour 6-digit recovery OTP is: ${otp}\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.\n\n— Office of Internationalization and External Linkages, Batanes State College`;
    const html = `
      <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 520px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
        <div style="background: #6b0f1a; color: #ffffff; padding: 16px 20px; border-bottom: 3px solid #d4af37;">
          <div style="font-size: 11px; letter-spacing: .08em; text-transform: uppercase; opacity: .85;">Batanes State College &bull; IELO</div>
          <div style="font-size: 17px; font-weight: 700; margin-top: 2px;">Password Recovery OTP</div>
        </div>
        <div style="padding: 20px;">
          <p style="margin: 0 0 12px;">Hello <strong>${escapeHtml(user.full_name)}</strong>,</p>
          <p style="margin: 0 0 16px; line-height: 1.5;">Use the 6-digit code below to reset the password for account <strong>${escapeHtml(user.username)}</strong>:</p>
          <div style="background: #f8fafc; border: 1px dashed #6b0f1a; border-radius: 8px; padding: 16px; text-align: center; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #6b0f1a;">
            ${otp}
          </div>
          <p style="margin: 16px 0 0; font-size: 13px; color: #475569;">This code will expire in <strong>10 minutes</strong>. If you did not request a password reset, you can safely ignore this email.</p>
        </div>
      </div>
    `;

    const mailResult = await sendNotificationEmail({ to: user.email, subject, text, html });
    if (!mailResult.sent) {
      if (mailResult.reason === 'smtp_not_configured') {
        return res.status(500).json({ error: 'Email service is not configured yet. Please contact the administrator.' });
      }
      return res.status(500).json({ error: `Failed to send recovery email: ${mailResult.reason}` });
    }

    // Mask email for user reassurance (e.g. ju***@gmail.com)
    const [localPart, domainPart] = String(user.email).split('@');
    const maskedEmail = domainPart
      ? `${localPart.slice(0, 2)}${'*'.repeat(Math.max(2, localPart.length - 2))}@${domainPart}`
      : 'your registered email';

    res.json({
      message: `A 6-digit recovery OTP has been sent to ${maskedEmail}. It expires in 10 minutes.`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reset Password — verify 6-digit OTP and set new password
app.post('/api/auth/reset-password', forgotLimiter, async (req, res) => {
  try {
    const identifier = String(req.body.identifier || '').trim();
    const otp = String(req.body.otp || '').replace(/\D/g, '').slice(0, 6);
    const newPassword = String(req.body.new_password || '');

    if (!identifier || otp.length !== 6) {
      return res.status(400).json({ error: 'Please enter your username/email and the 6-digit OTP code.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }

    const [users] = await pool.query(
      `SELECT id, full_name, username, role, office, is_active
       FROM users
       WHERE (LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?))
       LIMIT 1`,
      [identifier, identifier]
    );
    const user = users[0];
    if (!user || !user.is_active) {
      return res.status(400).json({ error: 'Invalid or expired OTP code.' });
    }

    const [resets] = await pool.query(
      `SELECT id, otp_hash, expires_at
       FROM password_resets
       WHERE user_id = ? AND used_at IS NULL AND expires_at > NOW()
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [user.id]
    );
    const resetRow = resets[0];
    if (!resetRow) {
      return res.status(400).json({ error: 'OTP code is invalid or has expired. Please request a new code.' });
    }

    const ok = await bcrypt.compare(otp, resetRow.otp_hash);
    if (!ok) {
      return res.status(400).json({ error: 'Incorrect OTP code. Please double-check your email and try again.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await pool.query(
      'UPDATE users SET password_hash = ?, must_change_password = FALSE WHERE id = ?',
      [newHash, user.id]
    );
    await pool.query('UPDATE password_resets SET used_at = NOW() WHERE id = ?', [resetRow.id]);

    await addLog(null, user, 'auth', 'Password Reset', `Password reset via email OTP (${user.username}).`);
    res.json({ message: 'Password reset successful! You can now sign in with your new password.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Change password (required on first login for Admin & Staff)
app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  try {
    const currentPassword = String(req.body.current_password || '');
    const newPassword = String(req.body.new_password || '');
    if (!currentPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'Current password and new password (min 6 characters) are required.' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }

    const [rows] = await pool.query('SELECT * FROM users WHERE id = ? LIMIT 1', [req.user.id]);
    const user = rows[0];
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const matches = await bcrypt.compare(currentPassword, user.password_hash);
    if (!matches) return res.status(400).json({ error: 'Current password is incorrect.' });

    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password_hash = ?, must_change_password = FALSE WHERE id = ?', [hash, user.id]);

    const payload = {
      id: user.id,
      full_name: user.full_name,
      username: user.username,
      role: user.role,
      office: user.office,
      must_change_password: false,
    };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
    await addLog(null, payload, 'auth', 'Password Changed', 'Account password updated by user.');
    res.json({ token, user: payload, message: 'Password updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Public registration (creates a Staff account; Admin accounts remain Admin-managed)
app.post('/api/auth/register', async (req, res) => {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const username = String(req.body.username || '').trim();
    const email = String(req.body.email || '').trim();
    const office = String(req.body.office || 'IELO').trim();
    const password = String(req.body.password || '');

    if (!fullName || !username || password.length < 6) {
      return res.status(400).json({ error: 'Full name, username, and password (min 6 characters) are required.' });
    }
    if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
      return res.status(400).json({ error: 'Username may only contain letters, numbers, dots, underscores, or hyphens.' });
    }

    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      `INSERT INTO users (full_name, username, email, password_hash, role, office, is_active, must_change_password)
       VALUES (?, ?, ?, ?, 'staff', ?, TRUE, FALSE)
       RETURNING id`,
      [fullName, username, email || null, hash, office || 'IELO']
    );

    const payload = {
      id: result.insertId,
      full_name: fullName,
      username,
      role: 'staff',
      office: office || 'IELO',
      must_change_password: false,
    };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
    await addLog(null, payload, 'auth', 'Account Registered', `New staff account "${username}" registered.`);
    res.status(201).json({ token, user: payload });
  } catch (err) {
    res.status(400).json({ error: err.code === '23505' ? 'That username is already taken.' : err.message });
  }
});

// Dashboard stats & analytics (focused views for office reviewer roles)
const REVIEWER_CONFIG = {
  csdb: {
    title: 'CSDB Review Dashboard',
    short: 'CSDB',
    stage: 'csdb',
    statusCol: 'csdb_status',
    endorsedNote: 'Endorsed to IELO',
    closedNote: 'Closed at CSDB',
  },
  acad_council: {
    title: 'Academic Council Review Dashboard',
    short: 'Academic Council',
    stage: 'parallel_review',
    statusCol: 'acad_council_status',
    endorsedNote: 'Endorsed toward BOT',
    closedNote: 'Closed at Acad. Council',
  },
  ias: {
    title: 'IAS Review Dashboard',
    short: 'IAS',
    stage: 'parallel_review',
    statusCol: 'ias_status',
    endorsedNote: 'Endorsed toward BOT',
    closedNote: 'Closed at IAS',
  },
  bot: {
    title: 'BOT Review Dashboard',
    short: 'BOT',
    stage: 'bot',
    statusCol: 'bot_status',
    endorsedNote: 'Proceeded to Purchasing',
    closedNote: 'Closed at BOT',
  },
};

app.get('/api/dashboard', requireAuth, async (req, res) => {
  try {
    const revCfg = REVIEWER_CONFIG[req.user.role];
    if (revCfg) {
      const [[{ pendingCount }]] = await pool.query(
        `SELECT COUNT(*)::int AS "pendingCount" FROM applications WHERE current_stage = ? AND ${revCfg.statusCol} = 'pending'`,
        [revCfg.stage]
      );
      const [[{ approvedCount }]] = await pool.query(
        `SELECT COUNT(*)::int AS "approvedCount" FROM applications WHERE ${revCfg.statusCol} = 'approved'`
      );
      const [[{ returnedCount }]] = await pool.query(
        `SELECT COUNT(*)::int AS "returnedCount" FROM applications WHERE ${revCfg.statusCol} = 'returned'`
      );
      const [[{ disapprovedCount }]] = await pool.query(
        `SELECT COUNT(*)::int AS "disapprovedCount" FROM applications WHERE ${revCfg.statusCol} = 'disapproved'`
      );
      const [queue] = await pool.query(
        `SELECT id, tracking_code, applicant_name, department, destination, start_date,
                ${revCfg.statusCol} AS review_status, overall_status, letter_received_at,
                EXTRACT(DAY FROM (NOW() - COALESCE(stage_entered_at, updated_at)))::int AS days_in_stage
         FROM applications
         WHERE current_stage = ? AND ${revCfg.statusCol} = 'pending'
         ORDER BY days_in_stage DESC, updated_at DESC`,
        [revCfg.stage]
      );
      const [recentReviewed] = await pool.query(
        `SELECT id, tracking_code, applicant_name, department, destination,
                ${revCfg.statusCol} AS review_status, updated_at
         FROM applications
         WHERE ${revCfg.statusCol} IN ('approved', 'returned', 'disapproved')
         ORDER BY updated_at DESC
         LIMIT 8`
      );

      return res.json({
        mode: 'reviewer',
        role: req.user.role,
        officeTitle: revCfg.title,
        officeShort: revCfg.short,
        endorsedNote: revCfg.endorsedNote,
        closedNote: revCfg.closedNote,
        stage: revCfg.stage,
        pendingCount: Number(pendingCount),
        approvedCount: Number(approvedCount),
        returnedCount: Number(returnedCount),
        disapprovedCount: Number(disapprovedCount),
        queue,
        recentReviewed,
      });
    }

    const [
      [stageRows],
      [statusRows],
      [[{ total }]],
      [[{ acadPending }]],
      [[{ iasPending }]],
      [[{ bottleneckCount }]],
      [[{ totalBudget }]],
      [byDepartment],
      [avgByStage],
      [parallelApps],
      [recentApps],
    ] = await Promise.all([
      pool.query('SELECT current_stage, COUNT(*)::int AS cnt FROM applications GROUP BY current_stage'),
      pool.query('SELECT overall_status, COUNT(*)::int AS cnt FROM applications GROUP BY overall_status'),
      pool.query('SELECT COUNT(*)::int AS total FROM applications'),
      pool.query("SELECT COUNT(*)::int AS \"acadPending\" FROM applications WHERE current_stage = 'parallel_review' AND acad_council_status = 'pending'"),
      pool.query("SELECT COUNT(*)::int AS \"iasPending\" FROM applications WHERE current_stage = 'parallel_review' AND ias_status = 'pending'"),
      pool.query(
        `SELECT COUNT(*)::int AS "bottleneckCount" FROM applications
         WHERE current_stage <> 'completed' AND overall_status <> 'disapproved'
           AND EXTRACT(DAY FROM (NOW() - COALESCE(stage_entered_at, updated_at)))::int >= 5`
      ),
      pool.query('SELECT COALESCE(SUM(estimated_budget), 0) AS "totalBudget" FROM applications'),
      pool.query(
        `SELECT department, COUNT(*)::int AS cnt, COALESCE(SUM(estimated_budget), 0) AS budget
         FROM applications
         GROUP BY department
         ORDER BY cnt DESC, budget DESC
         LIMIT 8`
      ),
      pool.query(
        `SELECT current_stage,
                COUNT(*)::int AS cnt,
                ROUND(AVG(EXTRACT(DAY FROM (NOW() - COALESCE(stage_entered_at, updated_at)))), 1) AS avg_days
         FROM applications
         WHERE current_stage <> 'completed' AND overall_status <> 'disapproved'
         GROUP BY current_stage`
      ),
      pool.query(
        `SELECT id, tracking_code, applicant_name, destination, start_date,
                acad_council_status, acad_reference_no, ias_status, ias_reference_no,
                EXTRACT(DAY FROM (NOW() - COALESCE(stage_entered_at, updated_at)))::int AS days_in_stage,
                updated_at
         FROM applications WHERE current_stage = 'parallel_review' ORDER BY days_in_stage DESC, updated_at DESC LIMIT 6`
      ),
      pool.query(
        `SELECT id, tracking_code, applicant_name, department, destination, start_date,
                current_stage, overall_status,
                EXTRACT(DAY FROM (NOW() - COALESCE(stage_entered_at, updated_at)))::int AS days_in_stage,
                updated_at
         FROM applications ORDER BY updated_at DESC LIMIT 8`
      ),
    ]);

    const stageCounts = {};
    for (const r of stageRows) stageCounts[r.current_stage] = Number(r.cnt);

    const statusCounts = {};
    for (const r of statusRows) statusCounts[r.overall_status] = Number(r.cnt);

    res.json({
      total: Number(total),
      totalBudget: Number(totalBudget),
      bottleneckCount: Number(bottleneckCount),
      stageCounts,
      statusCounts,
      acadPending: Number(acadPending),
      iasPending: Number(iasPending),
      byDepartment: byDepartment.map((d) => ({ ...d, cnt: Number(d.cnt), budget: Number(d.budget) })),
      avgByStage: avgByStage.map((s) => ({ ...s, cnt: Number(s.cnt), avg_days: Number(s.avg_days || 0) })),
      parallelApps,
      recentApps,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Helper for filtered applications query
function buildApplicationFilter(query, user = null) {
  const q = String(query.q || '').trim();
  const stage = String(query.stage || '').trim();
  const status = String(query.status || '').trim();
  const bottleneck = String(query.bottleneck || '').trim();
  const where = [];
  const params = [];

  if (user?.role === 'csdb') {
    where.push("current_stage = 'csdb'");
  } else if (user?.role === 'acad_council' || user?.role === 'ias') {
    where.push("current_stage = 'parallel_review'");
  } else if (user?.role === 'bot') {
    where.push("current_stage = 'bot'");
  }
  if (q) {
    where.push('(tracking_code ILIKE ? OR applicant_name ILIKE ? OR department ILIKE ? OR destination ILIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (stage) {
    where.push('current_stage = ?');
    params.push(stage);
  }
  if (status) {
    where.push('overall_status = ?');
    params.push(status);
  }
  if (bottleneck === '1') {
    where.push("current_stage <> 'completed' AND overall_status <> 'disapproved' AND EXTRACT(DAY FROM (NOW() - COALESCE(stage_entered_at, updated_at)))::int >= 5");
  }
  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

// Shared query for filtered exports
async function queryExportApplications(query, user) {
  const { whereSql, params } = buildApplicationFilter(query, user);
  const [rows] = await pool.query(
    `SELECT tracking_code, applicant_name, applicant_email, department, position, destination,
            event_title, start_date, end_date, estimated_budget, funding_source,
            current_stage, overall_status, csdb_status,
            acad_council_status, acad_reference_no, ias_status, ias_reference_no,
            bot_status, purchasing_status, post_travel_status,
            letter_received_at, letter_approved_at,
            EXTRACT(DAY FROM (NOW() - COALESCE(stage_entered_at, updated_at)))::int AS days_in_stage,
            created_at
     FROM applications ${whereSql} ORDER BY updated_at DESC`,
    params
  );
  return rows;
}

function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Excel Export (.xls styled workbook)
app.get('/api/applications/export/excel', requireAuth, async (req, res) => {
  try {
    const rows = await queryExportApplications(req.query, req.user);
    const headers = [
      'Tracking No.', 'Applicant Name', 'Email', 'Department / Office', 'Position', 'Destination',
      'Event Title', 'Date of Departure', 'Date of Return', 'Estimated Budget (PHP)', 'Funding Source',
      'Current Stage', 'Overall Status', 'CSDB', 'Academic Council', 'Acad. Council Ref #',
      'IAS', 'IAS Ref #', 'BOT', 'Purchasing', 'Post-Travel Status',
      'Letter Received', 'Letter Approved', 'Days Pending', 'Created At',
    ];
    const headerRow = headers.map((h) => `<th style="background:#6b0f1a;color:#ffffff;font-weight:bold;border:1px solid #cbd5e1;padding:6px 8px;">${escapeHtml(h)}</th>`).join('');
    const bodyRows = rows.map((r) => {
      const cells = [
        r.tracking_code, r.applicant_name, r.applicant_email, r.department, r.position, r.destination,
        r.event_title, r.start_date, r.end_date, r.estimated_budget, r.funding_source,
        r.current_stage, r.overall_status, r.csdb_status, r.acad_council_status, r.acad_reference_no,
        r.ias_status, r.ias_reference_no, r.bot_status, r.purchasing_status, r.post_travel_status,
        r.letter_received_at, r.letter_approved_at, r.days_in_stage, r.created_at,
      ];
      return `<tr>${cells.map((c) => `<td style="border:1px solid #e2e8f0;padding:5px 8px;">${escapeHtml(c)}</td>`).join('')}</tr>`;
    }).join('');

    const html = `<html><head><meta charset="utf-8" /></head><body>
      <h2 style="color:#6b0f1a;font-family:Arial,sans-serif;">Batanes State College — Foreign Travel Authority Applications</h2>
      <p style="font-family:Arial,sans-serif;font-size:12px;color:#475569;">Exported on ${new Date().toLocaleString()} (${rows.length} record(s))</p>
      <table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px;">
        <thead><tr>${headerRow}</tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
    </body></html>`;

    res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="travel-authority-export-${new Date().toISOString().slice(0, 10)}.xls"`);
    res.send('\uFEFF' + html);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// JSON Export (.json)
app.get('/api/applications/export/json', requireAuth, async (req, res) => {
  try {
    const rows = await queryExportApplications(req.query, req.user);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="travel-authority-export-${new Date().toISOString().slice(0, 10)}.json"`);
    res.send(JSON.stringify({ exported_at: new Date().toISOString(), count: rows.length, records: rows }, null, 2));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// CSV Export (Excel-compatible)
app.get('/api/applications/export/csv', requireAuth, async (req, res) => {
  try {
    const rows = await queryExportApplications(req.query, req.user);

    const headers = [
      'Tracking No.', 'Applicant Name', 'Email', 'Department / Office', 'Position', 'Destination',
      'Event Title', 'Date of Departure', 'Date of Return', 'Estimated Budget (PHP)', 'Funding Source',
      'Current Stage', 'Overall Status', 'CSDB', 'Academic Council', 'Acad. Council Ref #',
      'IAS', 'IAS Ref #', 'BOT', 'Purchasing', 'Post-Travel Status',
      'Letter Received', 'Letter Approved', 'Days Pending', 'Created At',
    ];
    const lines = [
      headers.map(csvCell).join(','),
      ...rows.map((r) => [
        r.tracking_code, r.applicant_name, r.applicant_email, r.department, r.position, r.destination,
        r.event_title, r.start_date, r.end_date, r.estimated_budget, r.funding_source,
        r.current_stage, r.overall_status, r.csdb_status, r.acad_council_status, r.acad_reference_no,
        r.ias_status, r.ias_reference_no, r.bot_status, r.purchasing_status, r.post_travel_status,
        r.letter_received_at, r.letter_approved_at, r.days_in_stage, r.created_at,
      ].map(csvCell).join(',')),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="travel-authority-export-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send('\uFEFF' + lines.join('\r\n'));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Applications list
app.get('/api/applications', requireAuth, async (req, res) => {
  try {
    const { whereSql, params } = buildApplicationFilter(req.query, req.user);
    const [rows] = await pool.query(
      `SELECT *,
              EXTRACT(DAY FROM (NOW() - COALESCE(stage_entered_at, updated_at)))::int AS days_in_stage
       FROM applications ${whereSql} ORDER BY updated_at DESC`,
      params
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create application (Admin & Staff only)
app.post('/api/applications', requireAuth, async (req, res) => {
  if (REVIEWER_CONFIG[req.user.role]) {
    return res.status(403).json({ error: 'Reviewer accounts cannot create applications.' });
  }
  try {
    const {
      applicant_name, applicant_email, department, position,
      destination, event_title, purpose, start_date, end_date,
      estimated_budget, funding_source, initial_stage, letter_received_at,
    } = req.body;

    if (!applicant_name || !applicant_email?.trim() || !department || !destination || !event_title?.trim() || !purpose || !start_date || !end_date) {
      return res.status(400).json({ error: 'Please fill in all required fields marked with *.' });
    }
    if (end_date < start_date) {
      return res.status(400).json({ error: 'End date cannot be earlier than start date.' });
    }

    const trackingCode = await generateTrackingCode();
    const stage = initial_stage === 'applicant' ? 'applicant' : 'loi';
    const receivedAt = letter_received_at ? new Date(letter_received_at) : new Date();

    const [result] = await pool.query(
      `INSERT INTO applications (
        tracking_code, applicant_name, applicant_email, department, position,
        destination, event_title, purpose, start_date, end_date,
        estimated_budget, funding_source, current_stage, overall_status,
        letter_received_at, stage_entered_at, created_by
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'in_progress', ?, NOW(), ?)
      RETURNING id`,
      [
        trackingCode, applicant_name.trim(), applicant_email?.trim() || null,
        department.trim(), position?.trim() || null, destination.trim(),
        event_title?.trim() || null, purpose.trim(), start_date, end_date,
        Number(estimated_budget || 0), funding_source?.trim() || null, stage,
        Number.isNaN(receivedAt.getTime()) ? new Date() : receivedAt, req.user.id,
      ]
    );

    await addLog(result.insertId, req.user, stage, 'Application Created', `Encoded with tracking code ${trackingCode}.`);

    // Send automatic email with Tracking # and LOI upload instructions
    const portalLink = portalUrlFor(trackingCode);
    await sendNotificationEmail({
      to: applicant_email?.trim() || null,
      subject: `[${trackingCode}] Foreign Travel Application Created — Action Required`,
      text:
        `Dear ${applicant_name.trim()},\n\n` +
        `Greetings from the Office of Internationalization and External Linkages (IELO), Batanes State College.\n\n` +
        `Your Foreign Travel Authority application for ${destination.trim()} has been created in the system.\n\n` +
        `HOW TO START COMPLIANCE:\n` +
        `1. Open the Applicant Portal: ${portalLink}\n` +
        `2. Enter your Tracking Code: ${trackingCode}\n` +
        `3. Enter your Registered Email: ${applicant_email?.trim()}\n` +
        `4. Click "Verify & Check Status"\n` +
        `5. Upload your Letter of Intent / Application Letter to begin LOI Review & CSDB endorsement.\n\n` +
        `Accepted formats: PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP, GIF (max 10 MB).\n` +
        `Note: If uploading a photo, please make sure it is clear, well-lit, and fully readable.\n\n` +
        `Respectfully,\nOffice of Internationalization and External Linkages (IELO)\nBatanes State College`,
      html: `
        <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 580px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
          <div style="background: #6b0f1a; color: #ffffff; padding: 14px 20px; border-bottom: 3px solid #d4af37;">
            <div style="font-size: 11px; letter-spacing: .08em; text-transform: uppercase; opacity: .85;">Batanes State College &bull; IELO</div>
            <div style="font-size: 16px; font-weight: 700; margin-top: 2px;">Foreign Travel Application Created</div>
          </div>
          <div style="padding: 20px; line-height: 1.55;">
            <p style="margin: 0 0 12px;">Dear <strong>${escapeHtml(applicant_name.trim())}</strong>,</p>
            <p style="margin: 0 0 14px;">Your Foreign Travel Authority application for <strong>${escapeHtml(destination.trim())}</strong> has been created. You may now start complying with your initial requirement.</p>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #6b0f1a; border-radius: 8px; padding: 12px 14px; font-size: 13.5px; margin-bottom: 16px;">
              <div><strong>Tracking Code:</strong> <strong>${escapeHtml(trackingCode)}</strong></div>
              <div><strong>Registered Email:</strong> <strong>${escapeHtml(applicant_email?.trim() || '')}</strong></div>
            </div>
            <p style="margin: 0 0 10px;"><strong>Next Step:</strong> Please open the Applicant Portal below, verify your application, and upload your <strong>Letter of Intent / Application Letter</strong> to start the LOI Review and CSDB endorsement.</p>
            <p style="margin: 0 0 16px;"><a href="${portalLink}" style="display: inline-block; background: #6b0f1a; color: #ffffff; text-decoration: none; padding: 10px 16px; border-radius: 7px; font-weight: 700; font-size: 13px;">Open Applicant Portal →</a></p>
            <p style="margin: 0; font-size: 12px; color: #64748b;">Accepted formats: PDF, DOC, DOCX, XLS, XLSX, CSV, PPT, PPTX, TXT, PNG, JPG, JPEG, WEBP, GIF (max 10 MB). If uploading a photo, please make sure it is clear, well-lit, and fully readable.</p>
          </div>
        </div>
      `,
    });

    res.status(201).json({ id: result.insertId, tracking_code: trackingCode });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Single application detail
app.get('/api/applications/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT *,
              EXTRACT(DAY FROM (NOW() - COALESCE(stage_entered_at, updated_at)))::int AS days_in_stage
       FROM applications WHERE id = ? LIMIT 1`,
      [id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Application not found.' });

    let docWhere = 'application_id = ?';
    if (req.user.role === 'acad_council') {
      docWhere += " AND (visible_acad = TRUE OR uploaded_by_type = 'acad_council')";
    } else if (req.user.role === 'ias') {
      docWhere += " AND (visible_ias = TRUE OR uploaded_by_type = 'ias')";
    } else if (req.user.role === 'bot') {
      docWhere += " AND (visible_bot = TRUE OR uploaded_by_type = 'bot')";
    }
    const [documents] = await pool.query(
      `SELECT * FROM application_documents WHERE ${docWhere} ORDER BY uploaded_at DESC`,
      [id]
    );
    const [logs] = await pool.query(
      'SELECT * FROM application_logs WHERE application_id = ? ORDER BY created_at DESC, id DESC',
      [id]
    );
    res.json({ application: rows[0], documents, logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// QR Code data URL for printable routing slip
app.get('/api/applications/:id/qr', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT tracking_code FROM applications WHERE id = ? LIMIT 1', [Number(req.params.id)]);
    if (!rows[0]) return res.status(404).json({ error: 'Application not found.' });
    const url = portalUrlFor(rows[0].tracking_code);
    const dataUrl = await QRCode.toDataURL(url, { margin: 1, width: 160 });
    res.json({ url, dataUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Download all uploaded requirements as an organized ZIP folder
app.get('/api/applications/:id/documents/zip', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [appRows] = await pool.query('SELECT tracking_code, applicant_name FROM applications WHERE id = ? LIMIT 1', [id]);
    if (!appRows[0]) return res.status(404).json({ error: 'Application not found.' });

    const [docs] = await pool.query(
      `SELECT d.requirement_key, d.original_filename, d.stored_filename,
              r.group_id, r.code, r.label
       FROM application_documents d
       LEFT JOIN requirement_items r ON r.item_key = d.requirement_key
       WHERE d.application_id = ?
       ORDER BY d.uploaded_at ASC`,
      [id]
    );
    if (!docs.length) return res.status(400).json({ error: 'No uploaded documents to download yet.' });

    // Require all active required items to be uploaded before exporting the compiled folder
    const activeReqs = await getActiveRequirements();
    const requiredKeys = activeReqs.filter((r) => Boolean(r.is_required)).map((r) => r.item_key);
    const uploadedSet = new Set(docs.map((d) => d.requirement_key));
    const missingCount = requiredKeys.filter((k) => !uploadedSet.has(k)).length;
    if (missingCount > 0) {
      return res.status(400).json({
        error: `Cannot download ZIP yet: ${missingCount} required document(s) are still missing. Complete all requirements first.`,
      });
    }

    const folderName = sanitizeFolderName(`${appRows[0].tracking_code} - ${appRows[0].applicant_name}`);
    const zipFilename = `${sanitizeFileName(appRows[0].tracking_code + '_' + appRows[0].applicant_name)}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);

    const archive = new ZipArchive({ zlib: { level: 9 } });
    archive.on('error', (err) => {
      console.error('ZIP error:', err.message);
      if (!res.headersSent) res.status(500).end();
    });
    archive.pipe(res);

    const usedPaths = new Set();
    for (const d of docs) {
      const fileBuffer = await downloadDocumentBuffer(d.stored_filename);
      if (!fileBuffer) continue;

      const groupFolder = d.requirement_key === 'letter_update'
        ? '00 - Letter Updates'
        : d.group_id === 'ias_submission'
          ? '02 - IAS Submission'
          : '01 - Assessment Requirements';
      const ext = path.extname(d.stored_filename) || path.extname(d.original_filename);
      const base = d.label
        ? sanitizeFileName(`${d.code || ''}_${d.label}`)
        : sanitizeFileName(path.basename(d.original_filename, ext));

      let entryName = path.posix.join(folderName, groupFolder, `${base}${ext}`);
      let ver = 2;
      while (usedPaths.has(entryName)) {
        entryName = path.posix.join(folderName, groupFolder, `${base}_v${ver}${ext}`);
        ver += 1;
      }
      usedPaths.add(entryName);
      archive.append(fileBuffer, { name: entryName });
    }
    await archive.finalize();
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
});

// Workflow actions
app.post('/api/applications/:id/action', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const {
      action, remarks = '', office = '', ched_reference_no = '',
      acad_reference_no = '', ias_reference_no = '',
      override_gate = false, post_travel_status = '', post_travel_notes = '',
    } = req.body;

    const [rows] = await pool.query('SELECT * FROM applications WHERE id = ? LIMIT 1', [id]);
    const current = rows[0];
    if (!current) return res.status(404).json({ error: 'Application not found.' });

    const note = String(remarks).trim() || null;
    const portalLink = portalUrlFor(current.tracking_code);
    const appLink = `${appBaseUrl()}/applications/${current.id}`;
    let message = 'Updated.';

    const notifyOfficeRole = async (targetRole, officeTitle) => {
      try {
        const [officeUsers] = await pool.query(
          "SELECT full_name, email FROM users WHERE role = ? AND is_active = TRUE AND email IS NOT NULL AND email <> ''",
          [targetRole]
        );
        if (!officeUsers.length) return;
        const subject = `[${current.tracking_code}] Action Required: Forwarded to ${officeTitle}`;
        await Promise.allSettled(
          officeUsers.map((u) => {
            const text =
              `Hello ${u.full_name},\n\n` +
              `A Foreign Travel Authority application has been forwarded to ${officeTitle} for your review.\n\n` +
              `Tracking No.: ${current.tracking_code}\n` +
              `Applicant: ${current.applicant_name}\n` +
              `Destination: ${current.destination}\n` +
              (note ? `Remarks: ${note}\n` : '') +
              `\nOpen application: ${appLink}\n\n` +
              `— BSC Office of Internationalization and External Linkages (IELO)`;
            const html = `
              <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 580px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
                <div style="background: #6b0f1a; color: #ffffff; padding: 14px 20px; border-bottom: 3px solid #d4af37;">
                  <div style="font-size: 11px; letter-spacing: .08em; text-transform: uppercase; opacity: .85;">Batanes State College &bull; IELO</div>
                  <div style="font-size: 16px; font-weight: 700; margin-top: 2px;">Forwarded to ${escapeHtml(officeTitle)}</div>
                </div>
                <div style="padding: 20px; line-height: 1.55;">
                  <p style="margin: 0 0 12px;">Hello <strong>${escapeHtml(u.full_name)}</strong>,</p>
                  <p style="margin: 0 0 14px;">A Foreign Travel Authority application has been forwarded to <strong>${escapeHtml(officeTitle)}</strong> for your review and action.</p>
                  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #6b0f1a; border-radius: 8px; padding: 12px 14px; font-size: 13px; margin-bottom: 16px;">
                    <div><strong>Tracking No.:</strong> ${escapeHtml(current.tracking_code)}</div>
                    <div><strong>Applicant:</strong> ${escapeHtml(current.applicant_name)}</div>
                    <div><strong>Destination:</strong> ${escapeHtml(current.destination)}</div>
                    ${note ? `<div><strong>Remarks:</strong> ${escapeHtml(note)}</div>` : ''}
                  </div>
                  <p style="margin: 0;"><a href="${appLink}" style="display: inline-block; background: #6b0f1a; color: #ffffff; text-decoration: none; padding: 9px 16px; border-radius: 7px; font-weight: 700; font-size: 13px;">Open Application →</a></p>
                </div>
              </div>`;
            return sendNotificationEmail({ to: u.email, subject, text, html });
          })
        );
      } catch (notifyErr) {
        console.error(`[OFFICE NOTIFY ERROR] ${targetRole}:`, notifyErr.message);
      }
    };

    // Office reviewer roles may only perform decisions for their own stage/office
    if (req.user.role === 'csdb') {
      const allowedCsdb = new Set(['csdb_approve', 'csdb_return', 'csdb_disapprove']);
      if (current.current_stage !== 'csdb' || !allowedCsdb.has(action)) {
        return res.status(403).json({ error: 'CSDB accounts can only review applications currently at the CSDB stage.' });
      }
    } else if (req.user.role === 'acad_council') {
      const allowed = new Set(['parallel_approve', 'parallel_return', 'parallel_disapprove', 'parallel_update_ref', 'parallel_revert']);
      if (current.current_stage !== 'parallel_review' || !allowed.has(action) || office !== 'acad_council') {
        return res.status(403).json({ error: 'Academic Council accounts can only review the Academic Council section at Step 5.' });
      }
    } else if (req.user.role === 'ias') {
      const allowed = new Set(['parallel_approve', 'parallel_return', 'parallel_disapprove', 'parallel_update_ref', 'parallel_revert']);
      if (current.current_stage !== 'parallel_review' || !allowed.has(action) || office !== 'ias') {
        return res.status(403).json({ error: 'IAS accounts can only review the IAS section at Step 5.' });
      }
    } else if (req.user.role === 'bot') {
      const allowed = new Set(['bot_approve', 'bot_return', 'bot_disapprove']);
      if (current.current_stage !== 'bot' || !allowed.has(action)) {
        return res.status(403).json({ error: 'BOT accounts can only review applications currently at the BOT stage.' });
      }
    }

    switch (action) {
      case 'to_loi':
        await pool.query("UPDATE applications SET current_stage = 'loi', overall_status = 'in_progress', letter_received_at = COALESCE(letter_received_at, NOW()), stage_entered_at = NOW() WHERE id = ?", [id]);
        await addLog(id, req.user, 'loi', 'Forwarded to LOI Review', note);
        message = 'Application moved to LOI Review.';
        break;
      case 'to_csdb':
        await pool.query("UPDATE applications SET current_stage = 'csdb', overall_status = 'in_progress', letter_approved_at = COALESCE(letter_approved_at, NOW()), stage_entered_at = NOW() WHERE id = ?", [id]);
        await addLog(id, req.user, 'csdb', 'Letter Approved & Endorsed to CSDB', note);
        await notifyOfficeRole('csdb', 'CSDB');
        message = 'Letter approved and endorsed to CSDB.';
        break;
      case 'return_revision':
        await pool.query("UPDATE applications SET overall_status = 'for_revision' WHERE id = ?", [id]);
        await addLog(id, req.user, current.current_stage, 'Returned for Revision', note);
        message = 'Marked as For Revision.';
        break;
      case 'csdb_approve':
        await pool.query(
          "UPDATE applications SET csdb_status = 'approved', current_stage = 'ielo', overall_status = 'for_requirements', letter_approved_at = COALESCE(letter_approved_at, NOW()), requirements_requested_at = NOW(), stage_entered_at = NOW() WHERE id = ?",
          [id]
        );
        await addLog(id, req.user, 'csdb', 'CSDB Approved → IELO Requested Requirements', note || 'Applicant may now upload requirements.');
        await sendNotificationEmail({
          to: current.applicant_email,
          subject: `[${current.tracking_code}] CSDB Approved — Please Upload Requirements`,
          text: `Hello ${current.applicant_name},\n\nYour foreign travel request (${current.destination}) has been approved by CSDB. Please upload all required documents at:\n${portalLink}\n\nRemarks: ${note || 'None'}`,
          html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Your foreign travel request (<strong>${current.destination}</strong>) has been <strong>approved by CSDB</strong>.</p><p>Please upload your required travel documents using your tracking code <strong>${current.tracking_code}</strong>:<br><a href="${portalLink}">${portalLink}</a></p>${note ? `<p><em>Remarks:</em> ${note}</p>` : ''}`,
        });
        message = 'CSDB Approved! Moved to IELO to collect uploaded requirements.';
        break;
      case 'csdb_return':
        await pool.query("UPDATE applications SET csdb_status = 'returned', overall_status = 'for_revision' WHERE id = ?", [id]);
        await addLog(id, req.user, 'csdb', 'Returned by CSDB', note);
        await sendNotificationEmail({
          to: current.applicant_email,
          subject: `[${current.tracking_code}] Returned by CSDB for Revision`,
          text: `Hello ${current.applicant_name},\n\nYour foreign travel request (${current.destination}) was returned by CSDB for revision.\nRemarks: ${note || 'Please coordinate with the IELO office.'}\n\nCheck status: ${portalLink}`,
          html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Your foreign travel request (<strong>${current.destination}</strong>) was <strong>returned by CSDB for revision</strong>.</p>${note ? `<p><em>Remarks:</em> ${note}</p>` : ''}<p><a href="${portalLink}">View on Applicant Portal →</a></p>`,
        });
        message = 'Returned by CSDB for revision.';
        break;
      case 'csdb_disapprove':
        await pool.query("UPDATE applications SET csdb_status = 'disapproved', overall_status = 'disapproved' WHERE id = ?", [id]);
        await addLog(id, req.user, 'csdb', 'Disapproved by CSDB', note);
        await sendNotificationEmail({
          to: current.applicant_email,
          subject: `[${current.tracking_code}] CSDB Decision: Disapproved`,
          text: `Hello ${current.applicant_name},\n\nYour foreign travel request (${current.destination}) was disapproved by CSDB.\nRemarks: ${note || 'Please contact the BSC IELO office for details.'}\n\nCheck status: ${portalLink}`,
          html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Your foreign travel request (<strong>${current.destination}</strong>) was <strong>disapproved by CSDB</strong>.</p>${note ? `<p><em>Remarks:</em> ${note}</p>` : ''}<p><a href="${portalLink}">View on Applicant Portal →</a></p>`,
        });
        message = 'Application marked as Disapproved by CSDB.';
        break;
      case 'request_reqs_again':
        await pool.query("UPDATE applications SET requirements_requested_at = NOW(), overall_status = 'for_requirements' WHERE id = ?", [id]);
        await addLog(id, req.user, 'ielo', 'Requirements Requested from Applicant', note);
        await sendNotificationEmail({
          to: current.applicant_email,
          subject: `[${current.tracking_code}] Reminder: Upload Travel Requirements`,
          text: `Hello ${current.applicant_name},\n\nPlease upload your pending foreign travel requirements at:\n${portalLink}`,
          html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Friendly reminder to upload your pending travel requirements here: <a href="${portalLink}">${portalLink}</a></p>`,
        });
        message = 'Requirements request logged (and notification prepared).';
        break;
      case 'forward_parallel': {
        // Completion Gate: check active required items
        const activeReqs = await getActiveRequirements();
        const requiredKeys = activeReqs.filter((r) => Boolean(r.is_required)).map((r) => r.item_key);
        const [uploadedDocs] = await pool.query('SELECT requirement_key, doc_status FROM application_documents WHERE application_id = ?', [id]);
        const uploadedSet = new Set(uploadedDocs.map((d) => d.requirement_key));
        const missingCount = requiredKeys.filter((k) => !uploadedSet.has(k)).length;

        if (missingCount > 0) {
          return res.status(400).json({
            error: `Cannot proceed to Step 5 (Academic Council & IAS): ${missingCount} required document(s) are still missing. Please complete all requirements first.`,
          });
        }

        await pool.query(
          `UPDATE applications SET current_stage = 'parallel_review', overall_status = 'in_progress',
           requirements_forwarded_at = NOW(), stage_entered_at = NOW(),
           acad_council_status = 'pending', acad_forwarded_at = NOW(), acad_reference_no = COALESCE(?, acad_reference_no), acad_council_updated_at = NOW(),
           ias_status = 'pending', ias_forwarded_at = NOW(), ias_reference_no = COALESCE(?, ias_reference_no), ias_updated_at = NOW()
           WHERE id = ?`,
          [String(acad_reference_no).trim() || null, String(ias_reference_no).trim() || null, id]
        );
        await addLog(id, req.user, 'parallel_review', 'Forwarded to Acad Council & IAS', note || 'Requirements forwarded separately to both Academic Council and IAS.');
        await sendNotificationEmail({
          to: current.applicant_email,
          subject: `[${current.tracking_code}] Requirements Forwarded to Academic Council & IAS`,
          text: `Hello ${current.applicant_name},\n\nYour verified travel requirements (${current.destination}) have been forwarded to both the Academic Council and IAS for parallel review.\n\nTrack progress: ${portalLink}`,
          html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Your verified travel requirements (<strong>${current.destination}</strong>) have been forwarded to both the <strong>Academic Council</strong> and <strong>IAS</strong> for parallel review.</p><p><a href="${portalLink}">Track progress on Applicant Portal →</a></p>`,
        });
        await Promise.allSettled([
          notifyOfficeRole('acad_council', 'Academic Council'),
          notifyOfficeRole('ias', 'IAS'),
        ]);
        message = 'Forwarded separately to both Academic Council and IAS.';
        break;
      }
      case 'parallel_update_ref': {
        const target = office === 'ias' ? 'ias' : 'acad_council';
        const refVal = String(office === 'ias' ? ias_reference_no : acad_reference_no).trim() || null;
        if (target === 'acad_council') {
          await pool.query('UPDATE applications SET acad_reference_no = ? WHERE id = ?', [refVal, id]);
        } else {
          await pool.query('UPDATE applications SET ias_reference_no = ? WHERE id = ?', [refVal, id]);
        }
        await addLog(id, req.user, target, `${target === 'ias' ? 'IAS' : 'Academic Council'} Ref # Updated`, refVal);
        message = 'Reference number saved.';
        break;
      }
      case 'parallel_approve':
      case 'parallel_return':
      case 'parallel_disapprove': {
        const target = office === 'ias' ? 'ias' : 'acad_council';
        const officeLabel = target === 'ias' ? 'IAS' : 'Academic Council';
        const nextStatus = action === 'parallel_approve' ? 'approved' : action === 'parallel_return' ? 'returned' : 'disapproved';
        const refVal = String(target === 'ias' ? ias_reference_no : acad_reference_no).trim() || null;

        if (target === 'acad_council') {
          await pool.query(
            'UPDATE applications SET acad_council_status = ?, acad_council_remarks = ?, acad_reference_no = COALESCE(?, acad_reference_no), acad_council_updated_at = NOW() WHERE id = ?',
            [nextStatus, note, refVal, id]
          );
        } else {
          await pool.query(
            'UPDATE applications SET ias_status = ?, ias_remarks = ?, ias_reference_no = COALESCE(?, ias_reference_no), ias_updated_at = NOW() WHERE id = ?',
            [nextStatus, note, refVal, id]
          );
        }
        await addLog(id, req.user, target, `${officeLabel}: ${nextStatus}`, [refVal ? `Ref: ${refVal}` : null, note].filter(Boolean).join(' — ') || null);

        const [[pair]] = await pool.query('SELECT acad_council_status, ias_status FROM applications WHERE id = ?', [id]);
        if (nextStatus === 'disapproved') {
          await pool.query("UPDATE applications SET overall_status = 'disapproved' WHERE id = ?", [id]);
          await sendNotificationEmail({
            to: current.applicant_email,
            subject: `[${current.tracking_code}] ${officeLabel} Decision: Disapproved`,
            text: `Hello ${current.applicant_name},\n\nYour travel request (${current.destination}) was disapproved by ${officeLabel}.\nRemarks: ${note || 'Please contact the BSC IELO office for details.'}\n\nCheck status: ${portalLink}`,
            html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Your travel request (<strong>${current.destination}</strong>) was <strong>disapproved by ${officeLabel}</strong>.</p>${note ? `<p><em>Remarks:</em> ${note}</p>` : ''}<p><a href="${portalLink}">View on Applicant Portal →</a></p>`,
          });
          message = `Disapproved by ${officeLabel}. Cannot proceed to BOT.`;
        } else if (nextStatus === 'returned') {
          await pool.query("UPDATE applications SET overall_status = 'for_revision' WHERE id = ?", [id]);
          await sendNotificationEmail({
            to: current.applicant_email,
            subject: `[${current.tracking_code}] Returned by ${officeLabel} for Revision`,
            text: `Hello ${current.applicant_name},\n\nYour travel request (${current.destination}) was returned by ${officeLabel} for revision.\nRemarks: ${note || 'Please check the Applicant Portal for details.'}\n\nCheck status: ${portalLink}`,
            html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Your travel request (<strong>${current.destination}</strong>) was <strong>returned by ${officeLabel}</strong> for revision.</p>${note ? `<p><em>Remarks:</em> ${note}</p>` : ''}<p><a href="${portalLink}">View on Applicant Portal →</a></p>`,
          });
          message = `Returned by ${officeLabel} for revision.`;
        } else if (pair.acad_council_status === 'approved' && pair.ias_status === 'approved') {
          await pool.query("UPDATE applications SET current_stage = 'bot', overall_status = 'in_progress', stage_entered_at = NOW() WHERE id = ?", [id]);
          await addLog(id, req.user, 'bot', 'Both Acad Council & IAS Approved → Ready for BOT', 'All parallel clearances complete.');
          await sendNotificationEmail({
            to: current.applicant_email,
            subject: `[${current.tracking_code}] Academic Council & IAS Approved — Proceeding to BOT`,
            text: `Hello ${current.applicant_name},\n\nGood news! Both the Academic Council and IAS approved your travel request (${current.destination}). It is now advancing to the Board of Trustees (BOT).\n\nTrack progress: ${portalLink}`,
            html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Both the <strong>Academic Council</strong> and <strong>IAS</strong> have approved your travel request (<strong>${current.destination}</strong>). It is now advancing to the <strong>Board of Trustees (BOT)</strong>.</p><p><a href="${portalLink}">Track progress on Applicant Portal →</a></p>`,
          });
          await notifyOfficeRole('bot', 'Board of Trustees (BOT)');
          message = 'Both Academic Council and IAS approved! Application moved to BOT.';
        } else {
          const waiting = target === 'acad_council' ? 'IAS' : 'Academic Council';
          await pool.query("UPDATE applications SET overall_status = 'in_progress' WHERE id = ?", [id]);
          await sendNotificationEmail({
            to: current.applicant_email,
            subject: `[${current.tracking_code}] ${officeLabel} Approved — Awaiting ${waiting}`,
            text: `Hello ${current.applicant_name},\n\n${officeLabel} has approved your travel request (${current.destination}). Awaiting ${waiting} clearance before proceeding to BOT.\n\nTrack progress: ${portalLink}`,
            html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p><strong>${officeLabel}</strong> has approved your travel request (<strong>${current.destination}</strong>). Awaiting <strong>${waiting}</strong> clearance before proceeding to BOT.</p><p><a href="${portalLink}">Track progress on Applicant Portal →</a></p>`,
          });
          message = `${officeLabel} approved. Waiting for ${waiting} before proceeding to BOT.`;
        }
        break;
      }
      case 'bot_approve':
        await pool.query(
          "UPDATE applications SET bot_status = 'approved', current_stage = 'purchasing', purchasing_status = 'in_progress', overall_status = 'in_progress', stage_entered_at = NOW() WHERE id = ?",
          [id]
        );
        await addLog(id, req.user, 'bot', 'BOT Approved → Proceed to Purchasing', note);
        await sendNotificationEmail({
          to: current.applicant_email,
          subject: `[${current.tracking_code}] BOT Approved — Proceeding to Purchasing`,
          text: `Hello ${current.applicant_name},\n\nGreat news! The Board of Trustees (BOT) approved your travel request (${current.destination}). It is now proceeding to Purchasing of Travel Requirements.\nTrack status: ${portalLink}`,
          html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>The <strong>Board of Trustees (BOT)</strong> approved your foreign travel request (<strong>${current.destination}</strong>). It is now proceeding to <strong>Purchasing of Travel Requirements</strong>.</p><p>Track progress: <a href="${portalLink}">${portalLink}</a></p>`,
        });
        message = 'BOT Approved! Proceed to Purchasing of Travel Requirements.';
        break;
      case 'bot_return':
        await pool.query("UPDATE applications SET bot_status = 'returned', overall_status = 'for_revision' WHERE id = ?", [id]);
        await addLog(id, req.user, 'bot', 'Returned by BOT', note);
        await sendNotificationEmail({
          to: current.applicant_email,
          subject: `[${current.tracking_code}] Returned by BOT for Revision`,
          text: `Hello ${current.applicant_name},\n\nYour travel request (${current.destination}) was returned by the Board of Trustees (BOT) for revision.\nRemarks: ${note || 'Please coordinate with the BSC IELO office.'}\n\nCheck status: ${portalLink}`,
          html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Your travel request (<strong>${current.destination}</strong>) was <strong>returned by the Board of Trustees (BOT)</strong> for revision.</p>${note ? `<p><em>Remarks:</em> ${note}</p>` : ''}<p><a href="${portalLink}">View on Applicant Portal →</a></p>`,
        });
        message = 'Returned by BOT for revision.';
        break;
      case 'bot_disapprove':
        await pool.query("UPDATE applications SET bot_status = 'disapproved', overall_status = 'disapproved' WHERE id = ?", [id]);
        await addLog(id, req.user, 'bot', 'Disapproved by BOT', note);
        await sendNotificationEmail({
          to: current.applicant_email,
          subject: `[${current.tracking_code}] BOT Decision: Disapproved`,
          text: `Hello ${current.applicant_name},\n\nYour travel request (${current.destination}) was disapproved by the Board of Trustees (BOT).\nRemarks: ${note || 'Please contact the BSC IELO office for details.'}\n\nCheck status: ${portalLink}`,
          html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Your travel request (<strong>${current.destination}</strong>) was <strong>disapproved by the Board of Trustees (BOT)</strong>.</p>${note ? `<p><em>Remarks:</em> ${note}</p>` : ''}<p><a href="${portalLink}">View on Applicant Portal →</a></p>`,
        });
        message = 'Marked as Disapproved by BOT.';
        break;
      case 'purchasing_done':
        await pool.query(
          "UPDATE applications SET purchasing_status = 'completed', current_stage = 'completed', overall_status = 'completed', post_travel_status = 'pending', stage_entered_at = NOW() WHERE id = ?",
          [id]
        );
        await addLog(id, req.user, 'purchasing', 'Purchasing Completed — Process Completed', note);
        await sendNotificationEmail({
          to: current.applicant_email,
          subject: `[${current.tracking_code}] Travel Requirements Purchased — Ready for Travel`,
          text: `Hello ${current.applicant_name},\n\nCongratulations! Purchasing of travel requirements for your trip (${current.destination}) is complete.\n\nPlease remember to submit your post-travel report / Re-Entry follow-up after returning.`,
          html: `<p>Hello <strong>${current.applicant_name}</strong>,</p><p>Purchasing of travel requirements for your trip (<strong>${current.destination}</strong>) is now <strong>complete</strong>.</p><p>Please remember to submit your post-travel report / Re-Entry follow-up after returning.</p>`,
        });
        message = 'Purchasing complete! Application is now completed.';
        break;
      case 'post_travel_update': {
        const valid = ['not_due', 'pending', 'submitted', 'cleared'].includes(post_travel_status) ? post_travel_status : 'pending';
        await pool.query('UPDATE applications SET post_travel_status = ?, post_travel_notes = ? WHERE id = ?', [valid, String(post_travel_notes).trim() || null, id]);
        await addLog(id, req.user, 'completed', `Post-Travel Status: ${valid}`, String(post_travel_notes).trim() || null);
        message = 'Post-travel / Re-Entry status updated.';
        break;
      }
      case 'parallel_revert': {
        if (current.current_stage !== 'parallel_review') {
          return res.status(400).json({ error: 'Can only undo while the application is still at Step 5 (Acad Council & IAS).' });
        }
        const target = office === 'ias' ? 'ias' : 'acad_council';
        const officeLabel = target === 'ias' ? 'IAS' : 'Academic Council';
        if (target === 'acad_council') {
          await pool.query(
            "UPDATE applications SET acad_council_status = 'pending', acad_council_updated_at = NOW(), overall_status = 'in_progress' WHERE id = ?",
            [id]
          );
        } else {
          await pool.query(
            "UPDATE applications SET ias_status = 'pending', ias_updated_at = NOW(), overall_status = 'in_progress' WHERE id = ?",
            [id]
          );
        }
        await addLog(id, req.user, target, `${officeLabel}: Approval Reverted to Pending`, note || 'Decision undone.');
        message = `${officeLabel} approval reverted back to Pending.`;
        break;
      }
      case 'revert_stage': {
        if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only.' });
        const stage = current.current_stage;
        if (stage === 'loi') {
          await pool.query("UPDATE applications SET current_stage = 'applicant', overall_status = 'in_progress', stage_entered_at = NOW() WHERE id = ?", [id]);
          await addLog(id, req.user, 'applicant', 'Stage Reverted (LOI → Applicant)', note);
          message = 'Reverted back to Applicant stage.';
        } else if (stage === 'csdb') {
          await pool.query("UPDATE applications SET current_stage = 'loi', csdb_status = 'pending', letter_approved_at = NULL, overall_status = 'in_progress', stage_entered_at = NOW() WHERE id = ?", [id]);
          await addLog(id, req.user, 'loi', 'Approval Reverted (CSDB → LOI)', note);
          message = 'Reverted back to LOI Review.';
        } else if (stage === 'ielo') {
          await pool.query("UPDATE applications SET current_stage = 'csdb', csdb_status = 'pending', letter_approved_at = NULL, overall_status = 'in_progress', stage_entered_at = NOW() WHERE id = ?", [id]);
          await addLog(id, req.user, 'csdb', 'Approval Reverted (IELO → CSDB)', note);
          message = 'CSDB approval reverted. Application is back at CSDB Review.';
        } else if (stage === 'parallel_review') {
          await pool.query(
            "UPDATE applications SET current_stage = 'ielo', acad_council_status = 'not_sent', ias_status = 'not_sent', acad_forwarded_at = NULL, ias_forwarded_at = NULL, requirements_forwarded_at = NULL, overall_status = 'for_verification', stage_entered_at = NOW() WHERE id = ?",
            [id]
          );
          await syncIeloStatus(id);
          await addLog(id, req.user, 'ielo', 'Stage Reverted (Parallel Review → IELO)', note);
          message = 'Reverted back to IELO Requirements stage.';
        } else if (stage === 'bot') {
          await pool.query(
            "UPDATE applications SET current_stage = 'parallel_review', bot_status = 'pending', acad_council_status = 'pending', ias_status = 'pending', overall_status = 'in_progress', stage_entered_at = NOW() WHERE id = ?",
            [id]
          );
          await addLog(id, req.user, 'parallel_review', 'Approval Reverted (BOT → Acad Council & IAS)', note);
          message = 'Reverted back to Academic Council & IAS review.';
        } else if (stage === 'purchasing') {
          await pool.query(
            "UPDATE applications SET current_stage = 'bot', bot_status = 'pending', purchasing_status = 'pending', overall_status = 'in_progress', stage_entered_at = NOW() WHERE id = ?",
            [id]
          );
          await addLog(id, req.user, 'bot', 'Approval Reverted (Purchasing → BOT)', note);
          message = 'BOT approval reverted. Application is back at BOT Review.';
        } else if (stage === 'completed') {
          await pool.query(
            "UPDATE applications SET current_stage = 'purchasing', purchasing_status = 'in_progress', overall_status = 'in_progress', stage_entered_at = NOW() WHERE id = ?",
            [id]
          );
          await addLog(id, req.user, 'purchasing', 'Stage Reverted (Completed → Purchasing)', note);
          message = 'Reverted back to Purchasing stage.';
        } else {
          return res.status(400).json({ error: 'Cannot revert from the initial stage.' });
        }
        break;
      }
      case 'reopen':
        if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only.' });
        await pool.query("UPDATE applications SET overall_status = 'in_progress', stage_entered_at = NOW() WHERE id = ?", [id]);
        await addLog(id, req.user, current.current_stage, 'Application Reopened by Admin', note);
        message = 'Application reopened.';
        break;
      default:
        return res.status(400).json({ error: 'Unknown workflow action.' });
    }

    res.json({ message });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Edit application details (Admin / Staff)
app.patch('/api/applications/:id', requireAuth, requireRole('admin', 'staff'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existingRows] = await pool.query('SELECT id, current_stage FROM applications WHERE id = ? LIMIT 1', [id]);
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Application not found.' });

    const applicant_name = String(req.body.applicant_name || '').trim();
    const applicant_email = String(req.body.applicant_email || '').trim();
    const department = String(req.body.department || '').trim();
    const position = String(req.body.position || '').trim();
    const destination = String(req.body.destination || '').trim();
    const event_title = String(req.body.event_title || '').trim();
    const purpose = String(req.body.purpose || '').trim();
    const start_date = req.body.start_date || null;
    const end_date = req.body.end_date || null;
    const estimated_budget = Number(req.body.estimated_budget || 0);
    const funding_source = String(req.body.funding_source || '').trim();
    const rawReceivedAt = String(req.body.letter_received_at || '').trim();
    const letter_received_at = rawReceivedAt ? rawReceivedAt.replace('T', ' ') : null;

    if (!applicant_name || !applicant_email || !department || !destination || !event_title || !purpose || !start_date || !end_date) {
      return res.status(400).json({ error: 'Please fill in all required fields.' });
    }
    if (end_date < start_date) {
      return res.status(400).json({ error: 'Date of Return must be on or after Date of Departure.' });
    }

    await pool.query(
      `UPDATE applications
       SET applicant_name = ?, applicant_email = ?, department = ?, position = ?,
           destination = ?, event_title = ?, purpose = ?, start_date = ?, end_date = ?,
           estimated_budget = ?, funding_source = ?,
           letter_received_at = COALESCE(?, letter_received_at)
       WHERE id = ?`,
      [
        applicant_name, applicant_email, department, position || null,
        destination, event_title, purpose, start_date, end_date,
        estimated_budget, funding_source || null,
        letter_received_at, id,
      ]
    );

    await addLog(id, req.user, existing.current_stage, 'Application Updated', 'Applicant or travel details were edited.');
    res.json({ message: 'Application details updated.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Messages / Email Composer endpoints (Admin & Staff)
app.get('/api/messages/templates', requireAuth, requireRole('admin', 'staff'), async (_req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT template_key, label, subject, body, updated_at FROM email_templates ORDER BY template_key ASC'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/messages/templates/:key', requireAuth, requireRole('admin', 'staff'), async (req, res) => {
  try {
    const key = String(req.params.key || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const label = String(req.body?.label || key).trim();
    const subject = String(req.body?.subject || '').trim();
    const body = String(req.body?.body || '').trim();
    if (!key || !subject || !body) {
      return res.status(400).json({ error: 'Template key, subject, and message body are required.' });
    }
    await pool.query(
      `INSERT INTO email_templates (template_key, label, subject, body, updated_at)
       VALUES (?, ?, ?, ?, NOW())
       ON CONFLICT (template_key) DO UPDATE SET
         label = EXCLUDED.label,
         subject = EXCLUDED.subject,
         body = EXCLUDED.body,
         updated_at = NOW()`,
      [key, label, subject, body]
    );
    res.json({ message: `Template "${label}" saved!` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/messages/users', requireAuth, requireRole('admin', 'staff'), async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, full_name, username, email, role, office
       FROM users
       WHERE is_active = TRUE
       ORDER BY role ASC, full_name ASC`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/messages/send-users', requireAuth, requireRole('admin', 'staff'), async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.user_ids)
      ? req.body.user_ids
      : req.body?.user_id
        ? [req.body.user_id]
        : [];
    const userIds = [...new Set(rawIds.map(Number).filter((n) => Number.isFinite(n) && n > 0))];
    const subjectTpl = String(req.body?.subject || '').trim();
    const messageTpl = String(req.body?.message || '').trim();

    if (userIds.length === 0 || !subjectTpl || !messageTpl) {
      return res.status(400).json({ error: 'Please select at least one user and enter both subject and message.' });
    }

    const [rows] = await pool.query(
      'SELECT id, full_name, username, email, role, office FROM users WHERE id = ANY(?::int[]) AND is_active = TRUE',
      [userIds]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'No matching active users found.' });

    const roleLabel = (r) =>
    ({
      admin: 'Administrator',
      staff: 'IELO Staff',
      csdb: 'CSDB Reviewer',
      acad_council: 'Academic Council Reviewer',
      ias: 'IAS Reviewer',
      bot: 'BOT Reviewer',
    }[r] || String(r || '').toUpperCase());

    const systemLoginUrl = loginUrl();
    const includesTempPassword = /\{temp_password\}/i.test(messageTpl) || /\{temp_password\}/i.test(subjectTpl);
    const generateTempPassword = () => `BSC-${crypto.randomInt(100000, 1000000)}`;

    const applyTokens = (str, u, tempPassword = '') =>
      String(str)
        .replace(/\{name\}/gi, u.full_name || '')
        .replace(/\{username\}/gi, u.username || '')
        .replace(/\{role\}/gi, roleLabel(u.role))
        .replace(/\{office\}/gi, u.office || '')
        .replace(/\{login_url\}/gi, systemLoginUrl)
        .replace(/\{temp_password\}/gi, tempPassword);

    let sentCount = 0;
    let previewCount = 0;
    let skippedNoEmail = 0;
    let failedCount = 0;
    let lastError = '';

    for (const u of rows) {
      if (!u.email) {
        skippedNoEmail += 1;
        continue;
      }

      let tempPassword = '';
      if (includesTempPassword) {
        tempPassword = generateTempPassword();
        const newHash = await bcrypt.hash(tempPassword, 10);
        await pool.query(
          'UPDATE users SET password_hash = ?, must_change_password = TRUE WHERE id = ?',
          [newHash, u.id]
        );
      }

      const subject = applyTokens(subjectTpl, u, tempPassword);
      const message = applyTokens(messageTpl, u, tempPassword);
      const textBody = `${message}\n\n— BSC Office of Internationalization and External Linkages (IELO)`;

      let htmlMessage = escapeHtml(message);
      if (systemLoginUrl) {
        const safeUrl = escapeHtml(systemLoginUrl);
        htmlMessage = htmlMessage.replaceAll(
          safeUrl,
          `<a href="${safeUrl}" style="color:#6b0f1a;font-weight:600;text-decoration:underline;">${safeUrl}</a>`
        );
      }
      if (u.username) {
        const safeUser = escapeHtml(u.username);
        const userBadge = `<strong>${safeUser}</strong>`;
        htmlMessage = htmlMessage.replace(new RegExp(`(username:\\s*)${safeUser.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i'), `$1${userBadge}`);
      }
      if (tempPassword) {
        const safePass = escapeHtml(tempPassword);
        const passBadge = `<strong>${safePass}</strong>`;
        htmlMessage = htmlMessage.replaceAll(safePass, passBadge);
      }

      const credentialsCard = includesTempPassword ? `
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-left:4px solid #6b0f1a;border-radius:8px;padding:14px 16px;margin:0 0 16px;font-size:13.5px;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#64748b;margin-bottom:8px;">Your Login Credentials</div>
          <div style="margin-bottom:6px;">Login Page: <a href="${systemLoginUrl}" style="color:#6b0f1a;font-weight:600;">${systemLoginUrl}</a></div>
          <div style="margin-bottom:6px;">Username: <strong>${escapeHtml(u.username)}</strong></div>
          <div>Temporary Password: <strong>${escapeHtml(tempPassword)}</strong></div>
        </div>
      ` : '';

      const htmlBody = `
        <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
          <div style="background: #6b0f1a; color: #ffffff; padding: 16px 20px; border-bottom: 3px solid #d4af37;">
            <div style="font-size: 11px; letter-spacing: .08em; text-transform: uppercase; opacity: .85;">Batanes State College &bull; IELO</div>
            <div style="font-size: 17px; font-weight: 700; margin-top: 2px;">Internal Office Notice</div>
          </div>
          <div style="padding: 20px;">
            <div style="white-space: pre-wrap; line-height: 1.6; margin: 0 0 16px;">${htmlMessage}</div>
            ${credentialsCard}
            <p style="margin: 18px 0 0; font-size: 12px; color: #64748b;">Sent by ${escapeHtml(req.user.full_name)} &bull; BSC Office of Internationalization and External Linkages (IELO)</p>
          </div>
        </div>
      `;

      const result = await sendNotificationEmail({ to: u.email, subject, text: textBody, html: htmlBody });
      const logSuffix = result.sent
        ? ''
        : result.reason === 'smtp_not_configured'
          ? ' (Preview only: SMTP not configured)'
          : ` (Failed: ${result.reason || 'unknown error'})`;

      await addLog(
        null,
        req.user,
        'system',
        'Message Sent',
        `To: ${u.full_name} (${u.email}) — Subject: ${subject}${logSuffix}`
      );

      if (result.sent) sentCount += 1;
      else if (result.reason === 'smtp_not_configured') previewCount += 1;
      else {
        failedCount += 1;
        lastError = result.reason || 'Unknown SMTP error';
      }
    }

    if (sentCount > 0) {
      return res.json({
        ok: true,
        sent: true,
        sentCount,
        message: `Email sent to ${sentCount} user(s)${skippedNoEmail ? ` (${skippedNoEmail} skipped — no email)` : ''}${failedCount ? `, ${failedCount} failed` : ''}.`,
      });
    }
    if (previewCount > 0) {
      return res.json({
        ok: true,
        sent: false,
        preview: true,
        message: `Logged preview email for ${previewCount} user(s). Configure SMTP_* in .env to send real emails.`,
      });
    }
    return res.status(400).json({
      error: skippedNoEmail > 0
        ? 'Selected user(s) do not have email addresses on file.'
        : `Failed to send email${lastError ? `: ${lastError}` : '.'}`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/messages/history', requireAuth, requireRole('admin', 'staff'), async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT l.id, l.application_id, l.actor_name, l.action, l.remarks, l.created_at,
              a.tracking_code, a.applicant_name, a.applicant_email
       FROM application_logs l
       LEFT JOIN applications a ON a.id = l.application_id
       WHERE l.action IN ('Message Sent', 'Email Sent', 'Requirements Requested from Applicant')
       ORDER BY l.created_at DESC
       LIMIT 50`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/messages/send', requireAuth, requireRole('admin', 'staff'), async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.application_ids)
      ? req.body.application_ids
      : req.body?.application_id
        ? [req.body.application_id]
        : [];
    const appIds = [...new Set(rawIds.map(Number).filter((n) => Number.isFinite(n) && n > 0))];
    const subjectTpl = String(req.body?.subject || '').trim();
    const messageTpl = String(req.body?.message || '').trim();

    if (appIds.length === 0 || !subjectTpl || !messageTpl) {
      return res.status(400).json({ error: 'Please select at least one recipient and enter both subject and message.' });
    }

    const [rows] = await pool.query(
      'SELECT id, tracking_code, applicant_name, applicant_email, destination, current_stage, overall_status FROM applications WHERE id = ANY(?::int[])',
      [appIds]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'No matching applications found.' });

    const escapeHtml = (s) =>
      String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const applyTokens = (str, a, portalLink) =>
      String(str)
        .replace(/\{name\}/gi, a.applicant_name || '')
        .replace(/\{tracking_code\}/gi, a.tracking_code || '')
        .replace(/\{id\}/gi, a.tracking_code || '')
        .replace(/\{destination\}/gi, a.destination || '')
        .replace(/\{stage\}/gi, String(a.current_stage || '').replace(/_/g, ' ').toUpperCase())
        .replace(/\{portal_link\}/gi, portalLink);

    let sentCount = 0;
    let previewCount = 0;
    let skippedNoEmail = 0;
    let failedCount = 0;
    let lastError = '';

    for (const appRow of rows) {
      if (!appRow.applicant_email) {
        skippedNoEmail += 1;
        continue;
      }

      const portalLink = portalUrlFor(appRow.tracking_code);
      const subject = applyTokens(subjectTpl, appRow, portalLink);
      const message = applyTokens(messageTpl, appRow, portalLink);

      const textBody =
        `${message}\n\n` +
        `Tracking No.: ${appRow.tracking_code}\n` +
        `Applicant Portal: ${portalLink}\n\n` +
        `— BSC Office of Internationalization and External Linkages (IELO)`;

      const safePortalLink = escapeHtml(portalLink);
      const htmlBodyMessage = escapeHtml(message).replaceAll(
        safePortalLink,
        `<a href="${safePortalLink}" style="color:#6b0f1a;font-weight:600;text-decoration:underline;">${safePortalLink}</a>`
      );
      const htmlBody = `
        <div style="font-family: Arial, sans-serif; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
          <div style="background: #6b0f1a; color: #ffffff; padding: 16px 20px; border-bottom: 3px solid #d4af37;">
            <div style="font-size: 11px; letter-spacing: .08em; text-transform: uppercase; opacity: .85;">Batanes State College &bull; IELO</div>
            <div style="font-size: 17px; font-weight: 700; margin-top: 2px;">Foreign Travel Authority Notice</div>
          </div>
          <div style="padding: 20px;">
            <div style="white-space: pre-wrap; line-height: 1.55; margin: 0 0 16px;">${htmlBodyMessage}</div>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; font-size: 13px;">
              <div><strong>Tracking No.:</strong> ${escapeHtml(appRow.tracking_code)}</div>
              <div style="margin-top: 6px;"><strong>Applicant Portal:</strong> <a href="${portalLink}" style="color: #6b0f1a;">${portalLink}</a></div>
            </div>
            <p style="margin: 18px 0 0; font-size: 12px; color: #64748b;">Sent by ${escapeHtml(req.user.full_name)} &bull; BSC Office of Internationalization and External Linkages (IELO)</p>
          </div>
        </div>
      `;

      const result = await sendNotificationEmail({
        to: appRow.applicant_email,
        subject,
        text: textBody,
        html: htmlBody,
      });

      const logSuffix = result.sent
        ? ''
        : result.reason === 'smtp_not_configured'
          ? ' (Preview only: SMTP not configured)'
          : ` (Failed: ${result.reason || 'unknown error'})`;

      await addLog(
        appRow.id,
        req.user,
        appRow.current_stage,
        'Message Sent',
        `To: ${appRow.applicant_email} — Subject: ${subject}${logSuffix}`
      );

      if (result.sent) sentCount += 1;
      else if (result.reason === 'smtp_not_configured') previewCount += 1;
      else {
        failedCount += 1;
        lastError = result.reason || 'Unknown SMTP error';
      }
    }

    if (sentCount > 0) {
      return res.json({
        ok: true,
        sent: true,
        sentCount,
        message: `Email sent to ${sentCount} recipient(s)${skippedNoEmail ? ` (${skippedNoEmail} skipped — no email)` : ''}${failedCount ? `, ${failedCount} failed` : ''}.`,
      });
    }

    if (previewCount > 0) {
      return res.json({
        ok: true,
        sent: false,
        preview: true,
        message: `Logged preview email for ${previewCount} recipient(s). Configure SMTP_* in .env to send real emails.`,
      });
    }

    return res.status(400).json({
      error: skippedNoEmail > 0
        ? 'Selected recipient(s) do not have email addresses on file.'
        : `Failed to send email${lastError ? `: ${lastError}` : '.'}`,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete application (Admin only)
app.delete('/api/applications/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [appInfoRows] = await pool.query('SELECT tracking_code, applicant_name FROM applications WHERE id = ? LIMIT 1', [id]);
    const [docs] = await pool.query('SELECT stored_filename FROM application_documents WHERE application_id = ?', [id]);
    const appFolderName = appInfoRows[0]
      ? sanitizeFolderName(`${appInfoRows[0].tracking_code} - ${appInfoRows[0].applicant_name}`)
      : null;
    await removeDocuments(docs.map((d) => d.stored_filename), appFolderName);
    await pool.query('DELETE FROM applications WHERE id = ?', [id]);
    res.json({ message: 'Application deleted.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Staff/Admin/CSDB document & letter update upload
app.post('/api/applications/:id/documents', requireAuth, upload.single('document'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const reqKey = String(req.body.requirement_key || 'other');
    const reviewNote = String(req.body.review_note || '').trim() || null;
    const rawStatus = String(req.body.doc_status || 'pending');
    const docStatus = ['pending', 'verified', 'needs_revision'].includes(rawStatus) ? rawStatus : 'pending';

    if (!req.file) return res.status(400).json({ error: 'Please select a file.' });

    const [rows] = await pool.query('SELECT * FROM applications WHERE id = ? LIMIT 1', [id]);
    if (!rows[0]) return res.status(404).json({ error: 'Application not found.' });

    // Reviewer users may only upload letter updates on applications at their own stage
    const revCfgUpload = REVIEWER_CONFIG[req.user.role];
    if (revCfgUpload && (reqKey !== 'letter_update' || rows[0].current_stage !== revCfgUpload.stage)) {
      return res.status(403).json({ error: `${revCfgUpload.short} accounts may only upload letter updates on ${revCfgUpload.short}-stage applications.` });
    }

    const label = reqKey === 'letter_update'
      ? (docStatus === 'verified' ? 'Approved / Signed Letter' : docStatus === 'needs_revision' ? 'Revision / Returned Letter' : 'Letter Status Update')
      : await getRequirementLabel(reqKey);
    const storedRel = await storeUploadedFile(rows[0], reqKey, req.file);
    await pool.query(
      `INSERT INTO application_documents (application_id, requirement_key, requirement_label, original_filename, stored_filename, file_size, mime_type, uploaded_by_type, uploaded_by_user_id, doc_status, review_note)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [id, reqKey, label, path.basename(req.file.originalname), storedRel, req.file.size, req.file.mimetype, req.user.role, req.user.id, docStatus, reviewNote]
    );
    await addLog(
      id,
      req.user,
      rows[0].current_stage,
      reqKey === 'letter_update' ? `Letter Update Uploaded (${label})` : 'Document Uploaded',
      `${path.basename(req.file.originalname)}${reviewNote ? ' — ' + reviewNote : ''}`
    );
    if (reqKey !== 'letter_update') {
      await syncIeloStatus(id);
    }
    res.status(201).json({ message: 'File uploaded successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

async function syncIeloStatus(appId) {
  const [[appRow]] = await pool.query(
    'SELECT current_stage, overall_status FROM applications WHERE id = ? LIMIT 1',
    [appId]
  );
  if (!appRow || appRow.current_stage !== 'ielo' || appRow.overall_status === 'disapproved') return;

  const [[{ reqTotal }]] = await pool.query(
    'SELECT COUNT(*)::int AS "reqTotal" FROM requirement_items WHERE is_active = TRUE AND is_required = TRUE'
  );
  const [[{ uploadedReq }]] = await pool.query(
    `SELECT COUNT(DISTINCT d.requirement_key)::int AS "uploadedReq"
     FROM application_documents d
     INNER JOIN requirement_items r ON r.item_key = d.requirement_key
     WHERE d.application_id = ? AND r.is_active = TRUE AND r.is_required = TRUE`,
    [appId]
  );
  const [[{ verifiedReq }]] = await pool.query(
    `SELECT COUNT(DISTINCT d.requirement_key)::int AS "verifiedReq"
     FROM application_documents d
     INNER JOIN requirement_items r ON r.item_key = d.requirement_key
     WHERE d.application_id = ? AND r.is_active = TRUE AND r.is_required = TRUE AND d.doc_status = 'verified'`,
    [appId]
  );
  const [[{ revCount }]] = await pool.query(
    `SELECT COUNT(*)::int AS "revCount"
     FROM application_documents
     WHERE application_id = ? AND requirement_key <> 'letter_update' AND doc_status = 'needs_revision'`,
    [appId]
  );

  let nextStatus = 'for_requirements';
  if (Number(revCount) > 0) {
    nextStatus = 'for_revision';
  } else if (Number(reqTotal) > 0 && Number(verifiedReq) >= Number(reqTotal)) {
    nextStatus = 'ready_to_forward';
  } else if (Number(reqTotal) > 0 && Number(uploadedReq) >= Number(reqTotal)) {
    nextStatus = 'for_verification';
  }

  if (appRow.overall_status !== nextStatus) {
    await pool.query('UPDATE applications SET overall_status = ? WHERE id = ?', [nextStatus, appId]);
  }
}

// Verify / request revision on a document (with optional review_note)
// Bulk preset for per-office document visibility (Admin & Staff)
app.post('/api/applications/:id/documents/visibility-preset', requireAuth, requireRole('admin', 'staff'), async (req, res) => {
  try {
    const appId = Number(req.params.id);
    const preset = String(req.body?.preset || '');
    if (preset === 'all') {
      await pool.query(
        `UPDATE application_documents
         SET visible_acad = TRUE, visible_ias = TRUE, visible_bot = TRUE
         WHERE application_id = ? AND requirement_key <> 'letter_update'`,
        [appId]
      );
      return res.json({ message: 'All documents shared with Acad Council, IAS, and BOT.' });
    }
    if (preset === 'by_group') {
      await pool.query(
        `UPDATE application_documents d
         SET visible_acad = COALESCE((SELECT r.group_id = 'general' FROM requirement_items r WHERE r.item_key = d.requirement_key LIMIT 1), TRUE),
             visible_ias = COALESCE((SELECT r.group_id = 'ias_submission' FROM requirement_items r WHERE r.item_key = d.requirement_key LIMIT 1), TRUE),
             visible_bot = TRUE
         WHERE d.application_id = ? AND d.requirement_key <> 'letter_update'`,
        [appId]
      );
      return res.json({ message: 'Applied default visibility by group (Acad: Assessment, IAS: IAS Submission, BOT: All).' });
    }
    return res.status(400).json({ error: 'Invalid preset.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update per-office document visibility (Admin & Staff)
app.patch('/api/documents/:docId/visibility', requireAuth, requireRole('admin', 'staff'), async (req, res) => {
  try {
    const docId = Number(req.params.docId);
    const { visible_acad, visible_ias, visible_bot } = req.body || {};
    const fields = [];
    const params = [];
    if (visible_acad !== undefined) { fields.push('visible_acad = ?'); params.push(Boolean(visible_acad)); }
    if (visible_ias !== undefined) { fields.push('visible_ias = ?'); params.push(Boolean(visible_ias)); }
    if (visible_bot !== undefined) { fields.push('visible_bot = ?'); params.push(Boolean(visible_bot)); }
    if (!fields.length) return res.status(400).json({ error: 'No visibility flags provided.' });
    params.push(docId);
    await pool.query(`UPDATE application_documents SET ${fields.join(', ')} WHERE id = ?`, params);
    res.json({ message: 'Office visibility updated.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/documents/:docId', requireAuth, async (req, res) => {
  try {
    const docId = Number(req.params.docId);
    const docStatus = req.body.doc_status === 'verified' ? 'verified' : 'needs_revision';
    const reviewNote = String(req.body.review_note || '').trim() || null;

    const [rows] = await pool.query('SELECT * FROM application_documents WHERE id = ? LIMIT 1', [docId]);
    if (!rows[0]) return res.status(404).json({ error: 'Document not found.' });
    const doc = rows[0];

    await pool.query('UPDATE application_documents SET doc_status = ?, review_note = ? WHERE id = ?', [docStatus, reviewNote, docId]);
    await addLog(doc.application_id, req.user, 'ielo', `Document ${docStatus}`, `${doc.original_filename}${reviewNote ? ' — ' + reviewNote : ''}`);
    if (doc.requirement_key !== 'letter_update') {
      await syncIeloStatus(doc.application_id);
    }

    if (docStatus === 'needs_revision') {
      const [appRows] = await pool.query('SELECT tracking_code, applicant_name, applicant_email FROM applications WHERE id = ? LIMIT 1', [doc.application_id]);
      if (appRows[0]?.applicant_email) {
        const portalLink = portalUrlFor(appRows[0].tracking_code);
        await sendNotificationEmail({
          to: appRows[0].applicant_email,
          subject: `[${appRows[0].tracking_code}] Revision Needed: ${doc.requirement_label}`,
          text: `Hello ${appRows[0].applicant_name},\n\nYour uploaded document "${doc.original_filename}" (${doc.requirement_label}) needs revision.\nReviewer note: ${reviewNote || 'Please re-upload an updated copy.'}\n\nRe-upload here: ${portalLink}`,
          html: `<p>Hello <strong>${appRows[0].applicant_name}</strong>,</p><p>Your uploaded document <strong>${doc.original_filename}</strong> (${doc.requirement_label}) has been marked as <strong>Needs Revision</strong>.</p><p><em>Reviewer note:</em> ${reviewNote || 'Please re-upload an updated copy.'}</p><p><a href="${portalLink}">Re-upload on Applicant Portal →</a></p>`,
        });
      }
    } else if (docStatus === 'verified' && doc.requirement_key !== 'letter_update') {
      const [appRows] = await pool.query('SELECT tracking_code, applicant_name, applicant_email, overall_status FROM applications WHERE id = ? LIMIT 1', [doc.application_id]);
      if (appRows[0]?.applicant_email && appRows[0].overall_status === 'ready_to_forward') {
        const portalLink = portalUrlFor(appRows[0].tracking_code);
        await sendNotificationEmail({
          to: appRows[0].applicant_email,
          subject: `[${appRows[0].tracking_code}] All Requirements Verified — Ready to Forward`,
          text: `Hello ${appRows[0].applicant_name},\n\nGood news! All your required foreign travel documents have been verified and are now ready to be forwarded to the Academic Council and IAS.\n\nTrack progress: ${portalLink}`,
          html: `<p>Hello <strong>${appRows[0].applicant_name}</strong>,</p><p>All your required foreign travel documents have been <strong>verified</strong> and are now ready to be forwarded to the <strong>Academic Council</strong> and <strong>IAS</strong>.</p><p><a href="${portalLink}">Track progress on Applicant Portal →</a></p>`,
        });
      }
    }

    res.json({ message: 'Document status updated.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Returns a short-lived signed read URL for Office Online preview (private bucket stays private)
app.get('/api/documents/:docId/preview-url', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, stored_filename, original_filename FROM application_documents WHERE id = ? LIMIT 1', [Number(req.params.docId)]);
    if (!rows[0]) return res.status(404).json({ error: 'File not found.' });
    const signedUrl = await createSignedReadUrl(rows[0].stored_filename, 300);
    if (!signedUrl) {
      return res.json({ mode: 'local', url: null });
    }
    res.json({ mode: 'signed', url: signedUrl });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Secure download / inline preview endpoint
app.get('/api/documents/:docId/download', async (req, res) => {
  try {
    const token = extractToken(req);
    if (!token) return res.status(401).json({ error: 'Authentication required.' });
    jwt.verify(token, JWT_SECRET);

    const [rows] = await pool.query('SELECT * FROM application_documents WHERE id = ? LIMIT 1', [Number(req.params.docId)]);
    if (!rows[0]) return res.status(404).json({ error: 'File not found.' });
    const fileBuffer = await downloadDocumentBuffer(rows[0].stored_filename);
    if (!fileBuffer) return res.status(404).json({ error: 'Stored file missing.' });

    const filename = path.basename(rows[0].stored_filename);
    if (rows[0].mime_type) res.setHeader('Content-Type', rows[0].mime_type);
    const disposition = req.query.preview === '1' ? 'inline' : 'attachment';
    res.setHeader('Content-Disposition', `${disposition}; filename="${filename.replace(/"/g, '')}"`);
    return res.send(fileBuffer);
  } catch {
    res.status(401).json({ error: 'Invalid or expired token.' });
  }
});

// Direct-to-Supabase signed upload URL (bypasses Vercel 4.5 MB serverless limit)
app.post('/api/applications/:id/documents/upload-url', requireAuth, async (req, res) => {
  try {
    if (!isSupabaseStorageConfigured) {
      return res.json({ mode: 'server' });
    }
    const id = Number(req.params.id);
    const reqKey = String(req.body.requirement_key || 'other');
    const filename = String(req.body.filename || '');
    const fileSize = Number(req.body.file_size || 0);
    if (!filename) return res.status(400).json({ error: 'Filename is required.' });
    if (fileSize > MAX_FILE_BYTES) {
      return res.status(400).json({ error: 'File too large. Maximum size is 10 MB.' });
    }

    const [rows] = await pool.query('SELECT * FROM applications WHERE id = ? LIMIT 1', [id]);
    if (!rows[0]) return res.status(404).json({ error: 'Application not found.' });

    const revCfgUpload = REVIEWER_CONFIG[req.user.role];
    if (revCfgUpload && (reqKey !== 'letter_update' || rows[0].current_stage !== revCfgUpload.stage)) {
      return res.status(403).json({ error: `${revCfgUpload.short} accounts may only upload letter updates on ${revCfgUpload.short}-stage applications.` });
    }

    const objectPath = await prepareUploadObjectPath(rows[0], reqKey, filename);
    const signed = await createSignedUploadUrl(objectPath);
    res.json({ mode: 'direct', ...signed });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Confirm direct-to-Supabase upload and record document metadata in PostgreSQL
app.post('/api/applications/:id/documents/confirm', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const reqKey = String(req.body.requirement_key || 'other');
    const reviewNote = String(req.body.review_note || '').trim() || null;
    const rawStatus = String(req.body.doc_status || 'pending');
    const docStatus = ['pending', 'verified', 'needs_revision'].includes(rawStatus) ? rawStatus : 'pending';
    const originalFilename = path.basename(String(req.body.original_filename || 'document'));
    const storedPath = String(req.body.stored_path || '').trim();
    const fileSize = Number(req.body.file_size || 0);
    const mimeType = String(req.body.mime_type || '') || null;

    if (!storedPath) return res.status(400).json({ error: 'Missing stored file path.' });
    if (fileSize > MAX_FILE_BYTES) {
      return res.status(400).json({ error: 'File too large. Maximum size is 10 MB.' });
    }

    const [rows] = await pool.query('SELECT * FROM applications WHERE id = ? LIMIT 1', [id]);
    if (!rows[0]) return res.status(404).json({ error: 'Application not found.' });

    const revCfgUpload = REVIEWER_CONFIG[req.user.role];
    if (revCfgUpload && (reqKey !== 'letter_update' || rows[0].current_stage !== revCfgUpload.stage)) {
      return res.status(403).json({ error: `${revCfgUpload.short} accounts may only upload letter updates on ${revCfgUpload.short}-stage applications.` });
    }

    const label = reqKey === 'letter_update'
      ? (docStatus === 'verified' ? 'Approved / Signed Letter' : docStatus === 'needs_revision' ? 'Revision / Returned Letter' : 'Letter Status Update')
      : await getRequirementLabel(reqKey);

    await pool.query(
      `INSERT INTO application_documents (application_id, requirement_key, requirement_label, original_filename, stored_filename, file_size, mime_type, uploaded_by_type, uploaded_by_user_id, doc_status, review_note)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [id, reqKey, label, originalFilename, storedPath, fileSize, mimeType, req.user.role, req.user.id, docStatus, reviewNote]
    );
    await addLog(
      id,
      req.user,
      rows[0].current_stage,
      reqKey === 'letter_update' ? `Letter Update Uploaded (${label})` : 'Document Uploaded',
      `${originalFilename}${reviewNote ? ' — ' + reviewNote : ''}`
    );
    if (reqKey !== 'letter_update') {
      await syncIeloStatus(id);
    }
    res.status(201).json({ message: 'File uploaded successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete an individual uploaded document (Admin / Staff)
app.delete('/api/applications/:id/documents/:docId', requireAuth, async (req, res) => {
  try {
    if (!['admin', 'staff'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Only Admin or Staff accounts can delete uploaded documents.' });
    }
    const appId = Number(req.params.id);
    const docId = Number(req.params.docId);
    const [docs] = await pool.query(
      'SELECT * FROM application_documents WHERE id = ? AND application_id = ? LIMIT 1',
      [docId, appId]
    );
    if (!docs[0]) return res.status(404).json({ error: 'Document not found.' });

    await removeDocuments([docs[0].stored_filename]);
    await pool.query('DELETE FROM application_documents WHERE id = ?', [docId]);
    await addLog(
      appId,
      req.user,
      'ielo',
      'Document Deleted',
      `Removed "${docs[0].original_filename}" (${docs[0].requirement_label}).`
    );
    if (docs[0].requirement_key !== 'letter_update') {
      await syncIeloStatus(appId);
    }
    res.json({ message: 'Document deleted successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUBLIC Applicant Portal routes (secured with Tracking Code + Registered Email verification)
app.get('/api/portal/:code', portalLimiter, async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const email = String(req.query.email || '').trim().toLowerCase();

    if (!code || !email) {
      return res.status(400).json({ error: 'Please enter both your tracking code and registered email address.' });
    }

    const [rows] = await pool.query('SELECT * FROM applications WHERE tracking_code = ? LIMIT 1', [code]);
    const appRow = rows[0];
    if (!appRow || !appRow.applicant_email || String(appRow.applicant_email).trim().toLowerCase() !== email) {
      return res.status(403).json({ error: 'Tracking code and email address do not match any application on file.' });
    }

    const [documents] = await pool.query(
      'SELECT id, requirement_key, requirement_label, original_filename, file_size, mime_type, uploaded_by_type, doc_status, review_note, uploaded_at FROM application_documents WHERE application_id = ? ORDER BY uploaded_at DESC',
      [appRow.id]
    );
    const requirements = await getActiveRequirements();
    res.json({ application: appRow, documents, requirements });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Direct-to-Supabase signed upload URL for Applicant Portal (bypasses Vercel 4.5 MB limit)
app.post('/api/portal/:code/upload-url', portalLimiter, async (req, res) => {
  try {
    if (!isSupabaseStorageConfigured) {
      return res.json({ mode: 'server' });
    }
    const code = String(req.params.code || '').trim().toUpperCase();
    const email = String(req.body.email || '').trim().toLowerCase();
    const reqKey = String(req.body.requirement_key || 'other');
    const filename = String(req.body.filename || '');
    const fileSize = Number(req.body.file_size || 0);
    if (!filename) return res.status(400).json({ error: 'Filename is required.' });
    if (fileSize > MAX_FILE_BYTES) {
      return res.status(400).json({ error: 'File too large. Maximum size is 10 MB.' });
    }

    const [rows] = await pool.query('SELECT * FROM applications WHERE tracking_code = ? LIMIT 1', [code]);
    const current = rows[0];
    if (!current || !email || !current.applicant_email || String(current.applicant_email).trim().toLowerCase() !== email) {
      return res.status(403).json({ error: 'Verification failed. Tracking code and registered email do not match.' });
    }

    const objectPath = await prepareUploadObjectPath(current, reqKey, filename);
    const signed = await createSignedUploadUrl(objectPath);
    res.json({ mode: 'direct', ...signed });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/portal/:code/upload/confirm', portalLimiter, async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const email = String(req.body.email || '').trim().toLowerCase();
    const reqKey = String(req.body.requirement_key || 'other');
    const originalFilename = path.basename(String(req.body.original_filename || 'document'));
    const storedPath = String(req.body.stored_path || '').trim();
    const fileSize = Number(req.body.file_size || 0);
    const mimeType = String(req.body.mime_type || '') || null;

    if (!storedPath) return res.status(400).json({ error: 'Missing stored file path.' });
    if (fileSize > MAX_FILE_BYTES) {
      return res.status(400).json({ error: 'File too large. Maximum size is 10 MB.' });
    }

    const [rows] = await pool.query('SELECT * FROM applications WHERE tracking_code = ? LIMIT 1', [code]);
    const current = rows[0];
    if (!current || !email || !current.applicant_email || String(current.applicant_email).trim().toLowerCase() !== email) {
      return res.status(403).json({ error: 'Verification failed. Tracking code and registered email do not match.' });
    }

    const label = reqKey === 'letter_update' ? 'Letter of Intent / Application Letter' : await getRequirementLabel(reqKey);
    await pool.query(
      `INSERT INTO application_documents (application_id, requirement_key, requirement_label, original_filename, stored_filename, file_size, mime_type, uploaded_by_type)
       VALUES (?,?,?,?,?,?,?,'applicant')`,
      [current.id, reqKey, label, originalFilename, storedPath, fileSize, mimeType]
    );
    await addLog(current.id, null, current.current_stage, 'Applicant Uploaded Requirement', `${label} (${originalFilename})`, current.applicant_name);
    await syncIeloStatus(current.id);
    res.status(201).json({ message: 'Requirement uploaded successfully!' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/portal/:code/upload', portalLimiter, upload.single('document'), async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const email = String(req.body.email || '').trim().toLowerCase();
    const reqKey = String(req.body.requirement_key || 'other');
    if (!req.file) return res.status(400).json({ error: 'Please select a file.' });

    const [rows] = await pool.query('SELECT * FROM applications WHERE tracking_code = ? LIMIT 1', [code]);
    const current = rows[0];
    if (!current || !email || !current.applicant_email || String(current.applicant_email).trim().toLowerCase() !== email) {
      return res.status(403).json({ error: 'Verification failed. Tracking code and registered email do not match.' });
    }

    const label = reqKey === 'letter_update' ? 'Letter of Intent / Application Letter' : await getRequirementLabel(reqKey);
    const storedRel = await storeUploadedFile(current, reqKey, req.file);
    await pool.query(
      `INSERT INTO application_documents (application_id, requirement_key, requirement_label, original_filename, stored_filename, file_size, mime_type, uploaded_by_type)
       VALUES (?,?,?,?,?,?,?,'applicant')`,
      [current.id, reqKey, label, path.basename(req.file.originalname), storedRel, req.file.size, req.file.mimetype]
    );
    await addLog(current.id, null, current.current_stage, 'Applicant Uploaded Requirement', `${label} (${path.basename(req.file.originalname)})`, current.applicant_name);
    await syncIeloStatus(current.id);
    res.status(201).json({ message: 'Requirement uploaded successfully!' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Portal document preview (secured by Tracking Code + Registered Email)
app.get('/api/portal/:code/documents/:docId/preview', portalLimiter, async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const email = String(req.query.email || '').trim().toLowerCase();
    const docId = Number(req.params.docId);

    const [apps] = await pool.query('SELECT id, applicant_email FROM applications WHERE tracking_code = ? LIMIT 1', [code]);
    const appRow = apps[0];
    if (!appRow || !email || !appRow.applicant_email || String(appRow.applicant_email).trim().toLowerCase() !== email) {
      return res.status(403).json({ error: 'Verification failed.' });
    }

    const [docs] = await pool.query(
      'SELECT id, original_filename, stored_filename, mime_type FROM application_documents WHERE id = ? AND application_id = ? LIMIT 1',
      [docId, appRow.id]
    );
    if (!docs[0]) return res.status(404).json({ error: 'Document not found.' });

    if (req.query.mode === 'url') {
      const signedUrl = await createSignedReadUrl(docs[0].stored_filename, 300);
      return res.json({ url: signedUrl || null });
    }

    const fileBuffer = await downloadDocumentBuffer(docs[0].stored_filename);
    if (!fileBuffer) return res.status(404).json({ error: 'Stored file missing.' });

    const filename = path.basename(docs[0].stored_filename);
    if (docs[0].mime_type) res.setHeader('Content-Type', docs[0].mime_type);
    res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/"/g, '')}"`);
    return res.send(fileBuffer);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Portal document delete (applicant can delete ONLY their own unverified uploads)
app.delete('/api/portal/:code/documents/:docId', portalLimiter, async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    const email = String(req.body?.email || req.query.email || '').trim().toLowerCase();
    const docId = Number(req.params.docId);

    const [apps] = await pool.query('SELECT id, applicant_name, applicant_email, current_stage FROM applications WHERE tracking_code = ? LIMIT 1', [code]);
    const appRow = apps[0];
    if (!appRow || !email || !appRow.applicant_email || String(appRow.applicant_email).trim().toLowerCase() !== email) {
      return res.status(403).json({ error: 'Verification failed. Tracking code and registered email do not match.' });
    }

    const [docs] = await pool.query(
      'SELECT * FROM application_documents WHERE id = ? AND application_id = ? LIMIT 1',
      [docId, appRow.id]
    );
    const doc = docs[0];
    if (!doc) return res.status(404).json({ error: 'Document not found.' });
    if (doc.uploaded_by_type !== 'applicant') {
      return res.status(403).json({ error: 'You can only delete files that you uploaded yourself.' });
    }
    if (doc.doc_status === 'verified') {
      return res.status(400).json({ error: 'Verified documents can no longer be deleted.' });
    }

    await removeDocuments([doc.stored_filename]);
    await pool.query('DELETE FROM application_documents WHERE id = ?', [doc.id]);
    await addLog(
      appRow.id,
      null,
      appRow.current_stage,
      'Applicant Deleted Document',
      `Removed "${doc.original_filename}" (${doc.requirement_label}).`,
      appRow.applicant_name
    );
    if (doc.requirement_key !== 'letter_update') {
      await syncIeloStatus(appRow.id);
    }
    res.json({ message: 'Document deleted successfully.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Users routes
app.get('/api/users', requireAuth, requireAdmin, async (_req, res) => {
  const [rows] = await pool.query('SELECT id, full_name, username, email, role, office, is_active, created_at FROM users ORDER BY id ASC');
  res.json(rows);
});

app.post('/api/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { full_name, username, email, office, role, password } = req.body;
    if (!full_name || !username || !password || String(password).length < 6) {
      return res.status(400).json({ error: 'Name, username, and password (min 6 chars) are required.' });
    }
    const hash = await bcrypt.hash(String(password), 10);
    const allowedRoles = new Set(['admin', 'staff', 'csdb', 'acad_council', 'ias', 'bot']);
    const safeRole = allowedRoles.has(role) ? role : 'staff';
    const defaultOfficeMap = {
      csdb: 'CSDB',
      acad_council: 'Academic Council',
      ias: 'IAS',
      bot: 'Board of Trustees (BOT)',
    };
    await pool.query(
      'INSERT INTO users (full_name, username, email, password_hash, role, office, is_active, must_change_password) VALUES (?,?,?,?,?,?,TRUE,TRUE)',
      [full_name.trim(), username.trim(), email?.trim() || null, hash, safeRole, office?.trim() || defaultOfficeMap[safeRole] || 'IELO']
    );
    res.status(201).json({ message: 'User created.' });
  } catch (err) {
    res.status(400).json({ error: err.code === '23505' ? 'Username already exists.' : err.message });
  }
});

app.patch('/api/users/:id/toggle', requireAuth, requireAdmin, async (req, res) => {
  const uid = Number(req.params.id);
  if (uid === req.user.id) return res.status(400).json({ error: 'You cannot deactivate your own account.' });
  await pool.query('UPDATE users SET is_active = NOT is_active WHERE id = ?', [uid]);
  res.json({ message: 'User status updated.' });
});

app.patch('/api/users/:id/password', requireAuth, requireAdmin, async (req, res) => {
  const newPass = String(req.body.new_password || '');
  if (newPass.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const hash = await bcrypt.hash(newPass, 10);
  await pool.query('UPDATE users SET password_hash = ?, must_change_password = TRUE WHERE id = ?', [hash, Number(req.params.id)]);
  res.json({ message: 'Password updated.' });
});

// Admin Activity Logs
app.get('/api/logs', requireAuth, requireAdmin, async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT l.*, a.tracking_code
     FROM application_logs l
     LEFT JOIN applications a ON a.id = l.application_id
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT 150`
  );
  res.json(rows);
});

// Serve built React frontend (dist/) when available so frontend + API share one server/URL
const DIST_DIR = path.resolve(__dirname, '../dist');
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  res.status(400).json({ error: err.message || 'Request failed.' });
});

let readyPromise = null;
export function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await pool.query('SELECT 1');
      await ensureSeedData();
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

async function start() {
  try {
    await ensureReady();
    const storageMode = isSupabaseStorageConfigured
      ? `Supabase Storage bucket "${STORAGE_BUCKET}"`
      : 'local uploads/ fallback (set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY for Supabase Storage)';
    app.listen(PORT, () => {
      console.log(`API server running on http://localhost:${PORT} (PostgreSQL connected | Storage: ${storageMode})`);
    });
  } catch (err) {
    console.error('FAILED to connect to PostgreSQL:', err.message);
    console.error('Check DATABASE_URL in .env and make sure database.supabase.sql has been run in Supabase SQL Editor.');
    process.exit(1);
  }
}

export { app };

if (!process.env.VERCEL) {
  start();
}
