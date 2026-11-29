import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import categoryRoutes from './routes/categories.js';
import gameRoutes from './routes/games.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fastify = Fastify({ logger: true });

// 1. Enable CORS for development (Admin 5173, Client 4321)
await fastify.register(cors, {
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true
});

// 2. Enable Multipart Uploads (Up to 150MB game ZIP files)
await fastify.register(multipart, {
  limits: {
    fileSize: 150 * 1024 * 1024, // 150 MB
  }
});

// 3. Serve uploaded assets (thumbnails, etc.)
await fastify.register(fastifyStatic, {
  root: path.resolve(__dirname, '../uploads'),
  prefix: '/uploads/',
  decorateReply: false
});

// 4. Serve extracted games for playing & testing
await fastify.register(fastifyStatic, {
  root: path.resolve(__dirname, '../../client/public/games'),
  prefix: '/games/',
  decorateReply: false
});

// 5. Register API Routes
await fastify.register(categoryRoutes, { prefix: '/api' });
await fastify.register(gameRoutes, { prefix: '/api' });

// Health check endpoint
fastify.get('/api/health', async () => {
  return { status: 'ok', server: 'OG Games Fastify API' };
});

// Paths to built frontends
const adminDistPath = path.resolve(__dirname, '../../admin/dist');
const clientDistPath = path.resolve(__dirname, '../../client/dist');

// 6. Serve Admin SPA at /admin/ if built
if (fs.existsSync(adminDistPath)) {
  fastify.get('/admin', (req, reply) => reply.redirect('/admin/'));
  await fastify.register(fastifyStatic, {
    root: adminDistPath,
    prefix: '/admin/',
    decorateReply: false
  });
}

// 7. Serve Client Portal at / if built
if (fs.existsSync(clientDistPath)) {
  await fastify.register(fastifyStatic, {
    root: clientDistPath,
    prefix: '/',
    decorateReply: false
  });
}

// 8. Unified SPA / Client fallback handler for single-port deployment
fastify.setNotFoundHandler((req, reply) => {
  const url = req.raw.url || '';

  // Never intercept backend API or static uploads/games with HTML
  if (url.startsWith('/api') || url.startsWith('/uploads') || url.startsWith('/games')) {
    return reply.status(404).send({ error: 'Endpoint or asset not found' });
  }

  // Admin SPA routes (/admin/* -> admin/dist/index.html)
  if (url.startsWith('/admin') && fs.existsSync(adminDistPath)) {
    return reply.sendFile('index.html', adminDistPath);
  }

  // Client pages fallback
  if (fs.existsSync(clientDistPath)) {
    const cleanUrl = url.split('?')[0].replace(/\/+$/, '');
    const possiblePaths = [
      path.join(clientDistPath, cleanUrl, 'index.html'),
      path.join(clientDistPath, `${cleanUrl}.html`),
      path.join(clientDistPath, 'index.html')
    ];
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        return reply.sendFile(path.relative(clientDistPath, p), clientDistPath);
      }
    }
  }

  reply.status(404).send({ error: 'Not found' });
});

const start = async () => {
  try {
    const port = process.env.PORT || 7000;
    await fastify.listen({ port: Number(port), host: '0.0.0.0' });
    console.log(`🚀 Unified Full-Stack OG Games Server running on http://localhost:${port}`);
    console.log(`   - Client Games Portal: http://localhost:${port}/`);
    console.log(`   - Admin Management Panel: http://localhost:${port}/admin/`);
    console.log(`   - REST API: http://localhost:${port}/api/`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
