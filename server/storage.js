import { StorageClient } from '@supabase/storage-js';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_DIR = path.resolve(__dirname, '../uploads');

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
export const STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'travel-documents';

export const isSupabaseStorageConfigured = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);

const supabaseStorage = isSupabaseStorageConfigured
  ? new StorageClient(`${SUPABASE_URL.replace(/\/+$/, '')}/storage/v1`, {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    })
  : null;

function ensureLocalDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function resolveLocalPath(objectPath) {
  const normalized = String(objectPath || '').replace(/\\/g, '/');
  const candidate = path.resolve(UPLOAD_DIR, normalized);
  if (candidate.startsWith(UPLOAD_DIR + path.sep)) return candidate;
  return null;
}

/**
 * Generates a non-colliding storage path inside the bucket/folder.
 * For Supabase Storage we append a short unique suffix on collision or timestamped key.
 */
export async function buildUniqueObjectPath(folderPath, baseName, ext) {
  const cleanDir = String(folderPath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
  const cleanExt = String(ext || '').toLowerCase();

  if (isSupabaseStorageConfigured) {
    const { data, error } = await supabaseStorage.from(STORAGE_BUCKET).list(cleanDir, {
      limit: 500,
    });
    if (error && !/not found/i.test(error.message)) {
      throw new Error(`Storage list failed: ${error.message}`);
    }
    const existing = new Set((data || []).map((item) => item.name));
    let finalName = `${baseName}${cleanExt}`;
    let version = 2;
    while (existing.has(finalName)) {
      finalName = `${baseName}_v${version}${cleanExt}`;
      version += 1;
    }
    return cleanDir ? `${cleanDir}/${finalName}` : finalName;
  }

  // Local fallback
  const targetDir = cleanDir ? path.join(UPLOAD_DIR, ...cleanDir.split('/')) : UPLOAD_DIR;
  ensureLocalDir(targetDir);
  let finalName = `${baseName}${cleanExt}`;
  let version = 2;
  while (fs.existsSync(path.join(targetDir, finalName))) {
    finalName = `${baseName}_v${version}${cleanExt}`;
    version += 1;
  }
  return cleanDir ? `${cleanDir}/${finalName}` : finalName;
}

export async function createSignedUploadUrl(objectPath) {
  if (!isSupabaseStorageConfigured) {
    return null;
  }
  const cleanPath = String(objectPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const { data, error } = await supabaseStorage
    .from(STORAGE_BUCKET)
    .createSignedUploadUrl(cleanPath);
  if (error || !data?.signedUrl) {
    throw new Error(`Failed to create signed upload URL: ${error?.message || 'unknown error'}`);
  }
  return {
    signedUrl: data.signedUrl,
    token: data.token,
    path: cleanPath,
  };
}

export async function createSignedReadUrl(objectPath, expiresIn = 300) {
  if (!isSupabaseStorageConfigured) {
    return null;
  }
  const cleanPath = String(objectPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const { data, error } = await supabaseStorage
    .from(STORAGE_BUCKET)
    .createSignedUrl(cleanPath, expiresIn);
  if (error || !data?.signedUrl) {
    throw new Error(`Failed to create preview URL: ${error?.message || 'unknown error'}`);
  }
  return data.signedUrl;
}

export async function uploadDocumentBuffer({ objectPath, buffer, contentType }) {
  const cleanPath = String(objectPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (isSupabaseStorageConfigured) {
    const { error } = await supabaseStorage
      .from(STORAGE_BUCKET)
      .upload(cleanPath, buffer, {
        contentType: contentType || 'application/octet-stream',
        upsert: false,
      });
    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }
    return cleanPath;
  }

  // Local fallback
  const fullPath = resolveLocalPath(cleanPath);
  if (!fullPath) throw new Error('Invalid local storage path.');
  ensureLocalDir(path.dirname(fullPath));
  fs.writeFileSync(fullPath, buffer);
  return cleanPath;
}

export async function downloadDocumentBuffer(objectPath) {
  const cleanPath = String(objectPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (isSupabaseStorageConfigured) {
    const { data, error } = await supabaseStorage
      .from(STORAGE_BUCKET)
      .download(cleanPath);
    if (error || !data) {
      return null;
    }
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  // Local fallback
  const candidate = resolveLocalPath(cleanPath);
  if (candidate && fs.existsSync(candidate)) {
    return fs.readFileSync(candidate);
  }
  const legacy = resolveLocalPath(path.basename(cleanPath));
  if (legacy && fs.existsSync(legacy)) {
    return fs.readFileSync(legacy);
  }
  return null;
}

export async function removeDocuments(objectPaths, appFolderName = null) {
  const cleanPaths = (objectPaths || [])
    .map((p) => String(p || '').replace(/\\/g, '/').replace(/^\/+/, ''))
    .filter(Boolean);

  if (isSupabaseStorageConfigured) {
    if (cleanPaths.length > 0) {
      const { error } = await supabaseStorage.from(STORAGE_BUCKET).remove(cleanPaths);
      if (error) {
        console.error('Supabase Storage remove warning:', error.message);
      }
    }
    return;
  }

  // Local fallback
  for (const p of cleanPaths) {
    const full = resolveLocalPath(p);
    if (full && fs.existsSync(full)) {
      try { fs.unlinkSync(full); } catch {}
    }
  }
  if (appFolderName) {
    const folderPath = path.join(UPLOAD_DIR, appFolderName);
    if (folderPath.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(folderPath)) {
      try { fs.rmSync(folderPath, { recursive: true, force: true }); } catch {}
    }
  }
}
