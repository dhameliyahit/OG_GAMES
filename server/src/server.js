import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import categoryRoutes from './routes/categories.js';
import gameRoutes from './routes/games.js';
import settingsRoutes from './routes/settings.js';
import issueRoutes from './routes/issues.js';
import autofetchRoutes from './routes/autofetch.js';
import authRoutes from './routes/auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fastify = Fastify({ logger: true });

// 1. Enable CORS for local dev ports (Admin 5173, Client 4321)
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
const uploadsRoot = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadsRoot)) {
  fs.mkdirSync(uploadsRoot, { recursive: true });
}
await fastify.register(fastifyStatic, {
  root: uploadsRoot,
  prefix: '/uploads/',
  decorateReply: false
});

// 4. Serve extracted games for playing & admin preview
const gamesRoot = path.resolve(__dirname, '../../client/public/games');
if (!fs.existsSync(gamesRoot)) {
  fs.mkdirSync(gamesRoot, { recursive: true });
}
await fastify.register(fastifyStatic, {
  root: gamesRoot,
  prefix: '/games/',
  decorateReply: false,
  setHeaders(res) {
    res.setHeader('Permissions-Policy', 'microphone=(), camera=(), geolocation=()');
  }
});

// 5. Register API Routes
await fastify.register(authRoutes, { prefix: '/api' });
await fastify.register(categoryRoutes, { prefix: '/api' });
await fastify.register(gameRoutes, { prefix: '/api' });
await fastify.register(settingsRoutes, { prefix: '/api' });
await fastify.register(issueRoutes, { prefix: '/api' });
await fastify.register(autofetchRoutes, { prefix: '/api' });

// Health check endpoint
fastify.get('/api/health', async () => {
  return { status: 'ok', server: 'OG Games Fastify API' };
});

// Paths to built frontends
const adminDistPath = path.resolve(__dirname, '../../admin/dist');
const clientStaticPath = path.resolve(__dirname, '../../client/dist/client');
const clientSsrEntryPath = path.resolve(__dirname, '../../client/dist/server/entry.mjs');

// 6. Serve Admin SPA at /admin/ if built
if (fs.existsSync(adminDistPath)) {
  fastify.get('/admin', (req, reply) => reply.redirect('/admin/'));
  await fastify.register(fastifyStatic, {
    root: adminDistPath,
    prefix: '/admin/',
    decorateReply: false
  });
}

// 7. Serve built Astro client static assets (_astro/*, favicon.svg, etc.)
if (fs.existsSync(clientStaticPath)) {
  await fastify.register(fastifyStatic, {
    root: clientStaticPath,
    prefix: '/',
    decorateReply: false,
    wildcard: false
  });
}

// Load Astro SSR middleware handler if built
let astroSsrHandler = null;
if (fs.existsSync(clientSsrEntryPath)) {
  try {
    const entryModule = await import(pathToFileURL(clientSsrEntryPath).href);
    astroSsrHandler = entryModule.handler;
  } catch (err) {
    console.warn('Could not load Astro SSR handler:', err.message);
  }
}

// 8. Unified SPA / Astro SSR fallback handler for single-port deployment
fastify.setNotFoundHandler((req, reply) => {
  const url = req.raw.url || '';

  // Never intercept backend API or static uploads/games with HTML
  if (url.startsWith('/api') || url.startsWith('/uploads') || url.startsWith('/games')) {
    return reply.status(404).send({ error: 'Endpoint or asset not found' });
  }

  // Admin SPA routes (/admin/* -> admin/dist/index.html)
  if (url.startsWith('/admin') && fs.existsSync(adminDistPath)) {
    const adminHtml = fs.readFileSync(path.join(adminDistPath, 'index.html'), 'utf8');
    return reply.type('text/html; charset=utf-8').send(adminHtml);
  }

  // Dynamic Astro SSR for all client portal pages (/, /game/:slug, /sitemap.xml, etc.)
  if (astroSsrHandler) {
    reply.hijack();
    astroSsrHandler(req.raw, reply.raw, (err) => {
      if (err) {
        req.log.error(err);
        if (!reply.raw.writableEnded) {
          reply.raw.statusCode = 500;
          reply.raw.end('Internal Server Error');
        }
        return;
      }
      if (!reply.raw.writableEnded) {
        reply.raw.statusCode = 404;
        reply.raw.end('Not Found');
      }
    });
    return;
  }

  reply.status(404).send({ error: 'Frontend not built yet. Run "npm run build" first.' });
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
