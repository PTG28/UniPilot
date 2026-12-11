// Small HTTP helpers on top of node:http: security headers, JSON in/out,
// static files from memory, client IP and rate limiting.

import { readdirSync, readFileSync } from 'node:fs';
import { join, extname, relative, sep } from 'node:path';

export class HttpError extends Error {
  constructor(status, message, { code, headers } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

export const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000'
};

export function sendJson(res, status, body, headers = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(payload);
}

/** Read a small JSON body. Requires Content-Length so oversized bodies are refused before reading. */
export async function readJsonBody(req, limit = 4096) {
  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (!type.startsWith('application/json')) throw new HttpError(415, 'Send the request as JSON.');
  const length = Number(req.headers['content-length']);
  if (!Number.isFinite(length)) throw new HttpError(411, 'Content-Length is required.');
  if (length > limit) throw new HttpError(413, 'Request is too large.');

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid JSON.');
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json'
};

/**
 * Read every file under `root` into memory, keyed by URL path. Only files in
 * this map can ever be served, so path tricks like /../.env cannot reach
 * anything else.
 */
export function loadStaticFiles(root) {
  const files = new Map();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      const type = MIME[extname(entry.name).toLowerCase()];
      if (!type) continue;
      const urlPath = '/' + relative(root, full).split(sep).join('/');
      const isImage = type.startsWith('image/');
      files.set(urlPath, { body: readFileSync(full), type, cache: isImage ? 'public, max-age=86400' : 'no-cache' });
    }
  };
  walk(root);
  if (files.has('/index.html')) files.set('/', files.get('/index.html'));
  return files;
}

/**
 * The visitor's IP. Behind a proxy (TRUST_PROXY=true) use the right-most
 * X-Forwarded-For entry: the one the proxy itself added. Entries further left
 * are whatever the visitor sent and can be faked.
 */
export function clientIp(req, trustProxy) {
  if (trustProxy) {
    const header = req.headers['x-forwarded-for'];
    if (typeof header === 'string') {
      const last = header.split(',').map((s) => s.trim()).filter(Boolean).at(-1);
      if (last) return last;
    }
  }
  return req.socket.remoteAddress || 'unknown';
}

/** Fixed-window rate limiter kept in memory. */
export function createRateLimiter({ windowMs, max, maxKeys = 20000 }) {
  const hits = new Map();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.reset <= now) hits.delete(key);
  }, windowMs);
  sweep.unref();

  return {
    take(key) {
      const now = Date.now();
      let entry = hits.get(key);
      if (!entry || entry.reset <= now) {
        if (hits.size >= maxKeys) hits.clear();
        entry = { count: 0, reset: now + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
      return { ok: entry.count <= max, retryAfter: Math.ceil((entry.reset - now) / 1000) };
    }
  };
}
