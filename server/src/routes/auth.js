import {
  getAdminCredentials,
  signAdminToken,
  extractBearerToken,
  verifyAdminToken,
} from '../utils/authToken.js';

export default async function authRoutes(fastify) {
  fastify.post('/auth/login', async (request, reply) => {
    const { email = '', password = '' } = request.body || {};
    const creds = getAdminCredentials();

    const cleanEmail = String(email).trim().toLowerCase();
    const expectedEmail = creds.email.toLowerCase();

    if (cleanEmail !== expectedEmail || String(password) !== creds.password) {
      return reply.code(401).send({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const user = {
      email: creds.email,
      name: creds.email.split('@')[0] || 'Admin',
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
}
