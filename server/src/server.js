import Fastify from 'fastify';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

import categoryRoutes from './routes/categories.js';
import gameRoutes from './routes/games.js';
import settingsRoutes from './routes/settings.js';
import issueRoutes from './routes/issues.js';
import autofetchRoutes from './routes/autofetch.js';
import authRoutes from './routes/auth.js';
import contactRoutes from './routes/contact.js';
import { getCachedSettings } from './routes/settings.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fastify = Fastify({ logger: true });

function applySecurityHeaders(req, setHeader) {
  setHeader('X-Content-Type-Options', 'nosniff');
  setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  setHeader('X-Frame-Options', 'SAMEORIGIN');
  setHeader('Permissions-Policy', 'microphone=(), camera=(), geolocation=()');

  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  if (proto === 'https') {
    setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const url = req.raw?.url || req.url || '';
  if (url.startsWith('/admin') || url.startsWith('/api')) {
    setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
}

// Security headers + Gzip/Brotli compression on Fastify payloads across portal and API
fastify.addHook('onSend', async (request, reply, payload) => {
  applySecurityHeaders(request, (k, v) => reply.header(k, v));

  if (!payload || reply.getHeader('content-encoding')) return payload;
  const contentType = String(reply.getHeader('content-type') || '');
  const isCompressible = /(text\/|application\/json|application\/javascript|application\/xml|image\/svg\+xml)/i.test(contentType);
  if (!isCompressible) return payload;

  const buf = Buffer.isBuffer(payload)
    ? payload
    : typeof payload === 'string'
      ? Buffer.from(payload)
      : null;
  if (!buf || buf.length < 1024) return payload;

  const acceptEnc = String(request.headers['accept-encoding'] || '');
  reply.header('Vary', 'Accept-Encoding');
  if (acceptEnc.includes('br')) {
    reply.header('Content-Encoding', 'br');
    return zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } });
  }
  if (acceptEnc.includes('gzip')) {
    reply.header('Content-Encoding', 'gzip');
    return zlib.gzipSync(buf, { level: 6 });
  }
  return payload;
});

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
  maxAge: 1000 * 60 * 60 * 24 * 30, // 30 days
  immutable: true,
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
  maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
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
await fastify.register(contactRoutes, { prefix: '/api' });

// Dynamic AdSense /ads.txt endpoint backed by RAM-cached settings
fastify.get('/ads.txt', async (request, reply) => {
  const settings = getCachedSettings();
  const customTxt = (settings.custom_ads_txt || '').trim();
  if (customTxt) {
    return reply.type('text/plain; charset=utf-8').send(`${customTxt}\n`);
  }

  const rawClient = (settings.adsense_client_id || '').trim();
  const pubId = rawClient.replace(/^ca-/i, '');
  if (/^pub-\d{10,}$/i.test(pubId)) {
    return reply
      .type('text/plain; charset=utf-8')
      .send(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`);
  }

  return reply
    .type('text/plain; charset=utf-8')
    .send('# Configure AdSense Publisher ID (ca-pub-...) in OG Gamz Admin Settings to auto-publish google.com Authorized Digital Sellers.\n');
});

// Health check endpoint
fastify.get('/api/health', async () => {
  return { status: 'ok', server: 'OG Gamz Fastify API' };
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
    maxAge: 1000 * 60 * 60 * 24 * 7,
    decorateReply: false,
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  });
}

// 7. Serve built Astro client static assets (_astro/*, favicon.svg, etc.)
if (fs.existsSync(clientStaticPath)) {
  await fastify.register(fastifyStatic, {
    root: clientStaticPath,
    prefix: '/',
    maxAge: 1000 * 60 * 60 * 24 * 7,
    decorateReply: false,
    wildcard: false,
    setHeaders(res, filePath) {
      if (filePath.includes(`${path.sep}_astro${path.sep}`) || filePath.includes('/_astro/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    }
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
    applySecurityHeaders(req, (k, v) => reply.raw.setHeader(k, v));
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
    console.log(`🚀 Unified Full-Stack OG Gamz Server running on http://localhost:${port}`);
    console.log(`   - Client Games Portal: http://localhost:${port}/`);
    console.log(`   - Admin Management Panel: http://localhost:${port}/admin/`);
    console.log(`   - REST API: http://localhost:${port}/api/`);
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};

start();
