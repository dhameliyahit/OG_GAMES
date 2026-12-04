import crypto from 'node:crypto';
import db from '../db/database.js';

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

const getAuthSecret = () => {
  if (process.env.ADMIN_SECRET && process.env.ADMIN_SECRET.trim()) {
    return process.env.ADMIN_SECRET.trim();
  }
  const existing = db.prepare("SELECT value FROM site_settings WHERE key = '_admin_jwt_secret'").get();
  if (existing?.value) {
    return existing.value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare(`
    INSERT INTO site_settings (key, value, updated_at)
    VALUES ('_admin_jwt_secret', ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO NOTHING
  `).run(generated);
  const row = db.prepare("SELECT value FROM site_settings WHERE key = '_admin_jwt_secret'").get();
  return row?.value || generated;
};

export const getAdminCredentials = () => ({
  email: (process.env.ADMIN_EMAIL || 'admin@gmail.com').trim(),
  password: process.env.ADMIN_PASSWORD || '123456',
});

export const signAdminToken = (userPayload) => {
  const payload = {
    email: userPayload.email,
    name: userPayload.name || 'Admin',
    role: userPayload.role || 'Super Admin',
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
};

export const verifyAdminToken = (token) => {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (!payload?.email || !payload?.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
};

export const extractBearerToken = (request) => {
  const header = request.headers?.authorization || request.headers?.Authorization || '';
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return '';
};

export const isAdminRequest = (request) => {
  const token = extractBearerToken(request);
  return Boolean(verifyAdminToken(token));
};

export const requireAdmin = async (request, reply) => {
  const token = extractBearerToken(request);
  const adminUser = verifyAdminToken(token);
  if (!adminUser) {
    return reply.code(401).send({
      success: false,
      message: 'Admin authentication required. Please sign in.',
    });
  }
  request.adminUser = adminUser;
};
