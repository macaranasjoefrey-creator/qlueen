import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

function getOrCreateSigningSecret(): string {
  const fromEnv = (process.env.ASSET_SIGNING_SECRET || '').trim();
  if (fromEnv) return fromEnv;

  const secretPath = path.join(UPLOADS_ROOT, '.signing-secret');
  try {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) {
      return existing;
    }
  } catch {
    // Secret file does not exist yet
  }

  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  } catch {
    // Ignore write failure in read-only filesystems and use in-memory secret
  }
  return generated;
}

const SIGNING_SECRET = getOrCreateSigningSecret();

export function sanitizeSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_\-.]/g, '_');
}

export function resolveSafeUserPath(uid: string, fileName: string): string {
  const safeUid = sanitizeSegment(uid);
  const safeName = sanitizeSegment(path.basename(fileName));
  if (!safeUid || !safeName || safeName === '.' || safeName === '..') {
    throw new Error('Invalid file path');
  }
  const userDir = path.resolve(UPLOADS_ROOT, safeUid);
  if (!userDir.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error('Invalid directory scope');
  }
  fs.mkdirSync(userDir, { recursive: true });
  const resolved = path.resolve(userDir, safeName);
  if (!resolved.startsWith(userDir + path.sep)) {
    throw new Error('Path traversal blocked');
  }
  return resolved;
}

export function createSignedAssetUrl(uid: string, fileName: string, ttlSeconds = 60 * 60 * 24 * 7): string {
  const safeUid = sanitizeSegment(uid);
  const safeName = sanitizeSegment(path.basename(fileName));
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${safeUid}/${safeName}:${exp}`;
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('hex');
  return `/api/assets/file/${encodeURIComponent(safeUid)}/${encodeURIComponent(safeName)}?exp=${exp}&sig=${sig}`;
}

export function verifySignedAssetUrl(uid: string, fileName: string, expRaw: string, sigRaw: string): boolean {
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const safeUid = sanitizeSegment(uid);
  const safeName = sanitizeSegment(path.basename(fileName));
  const payload = `${safeUid}/${safeName}:${exp}`;
  const expected = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('hex');
  if (sigRaw.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(sigRaw, 'utf8'), Buffer.from(expected, 'utf8'));
}

export function parseLocalAssetUrl(storageUrl: string): { uid: string; fileName: string } | null {
  try {
    const url = new URL(storageUrl, 'http://localhost');
    const match = url.pathname.match(/^\/api\/assets\/file\/([^/]+)\/([^/]+)$/);
    if (!match) return null;
    const exp = url.searchParams.get('exp') || '';
    const sig = url.searchParams.get('sig') || '';
    const uid = decodeURIComponent(match[1]);
    const fileName = decodeURIComponent(match[2]);
    if (!verifySignedAssetUrl(uid, fileName, exp, sig)) {
      return null;
    }
    return { uid, fileName };
  } catch {
    return null;
  }
}

export function validateExternalMediaUrl(rawUrl: string, allowedHosts?: string[]): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS media URLs are permitted.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '169.254.169.254' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error('Blocked private or loopback media host.');
  }
  if (allowedHosts && allowedHosts.length > 0 && !allowedHosts.includes(host)) {
    throw new Error(`Unexpected media host: ${host}`);
  }
  return parsed;
}
