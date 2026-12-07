import {
  getAdminEmail,
  verifyAdminCredentials,
  updateAdminCredentials,
  signAdminToken,
  extractBearerToken,
  verifyAdminToken,
  requireAdmin,
} from '../utils/authToken.js';

const loginAttempts = new Map();
const MAX_ATTEMPTS = 12;
const WINDOW_MS = 15 * 60 * 1000;

export default async function authRoutes(fastify) {
  fastify.post('/auth/login', async (request, reply) => {
    const ip = request.ip || 'unknown';
    const now = Date.now();
    const record = loginAttempts.get(ip);

    if (record && now - record.firstAt < WINDOW_MS && record.count >= MAX_ATTEMPTS) {
      return reply.code(429).send({
        success: false,
        message: 'Too many failed login attempts. Please wait 15 minutes and try again.',
      });
    }

    const { email = '', password = '' } = request.body || {};
    if (!verifyAdminCredentials(email, password)) {
      const next =
        !record || now - record.firstAt >= WINDOW_MS
          ? { count: 1, firstAt: now }
          : { count: record.count + 1, firstAt: record.firstAt };
      loginAttempts.set(ip, next);
      return reply.code(401).send({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    loginAttempts.delete(ip);
    const activeEmail = getAdminEmail();
    const user = {
      email: activeEmail,
      name: activeEmail.split('@')[0] || 'Admin',
      role: 'Super Admin',
    };
    const token = signAdminToken(user);

    return {
      success: true,
      token,
      user,
    };
  });

  fastify.get('/auth/verify', async (request, reply) => {
    const token = extractBearerToken(request);
    const adminUser = verifyAdminToken(token);
    if (!adminUser) {
      return reply.code(401).send({
        success: false,
        message: 'Session expired or unauthorized.',
      });
    }

    return {
      success: true,
      user: {
        email: adminUser.email,
        name: adminUser.name,
        role: adminUser.role,
      },
    };
  });

  fastify.post('/auth/change-password', { preHandler: requireAdmin }, async (request, reply) => {
    const { currentPassword = '', newEmail = '', newPassword = '' } = request.body || {};
    const activeEmail = getAdminEmail();

    if (!verifyAdminCredentials(activeEmail, currentPassword)) {
      return reply.code(400).send({
        success: false,
        message: 'Current password is incorrect.',
      });
    }

    if (newPassword && String(newPassword).length < 6) {
      return reply.code(400).send({
        success: false,
        message: 'New password must be at least 6 characters.',
      });
    }

    if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(newEmail).trim())) {
      return reply.code(400).send({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }

    if (!newPassword && !newEmail?.trim()) {
      return reply.code(400).send({
        success: false,
        message: 'Provide a new email or new password to update.',
      });
    }

    const updatedEmail = updateAdminCredentials(newEmail, newPassword);
    const user = {
      email: updatedEmail,
      name: updatedEmail.split('@')[0] || 'Admin',
      role: 'Super Admin',
    };
    const token = signAdminToken(user);

    return {
      success: true,
      message: 'Admin credentials updated securely.',
      token,
      user,
    };
  });
}
