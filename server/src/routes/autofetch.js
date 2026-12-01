import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from '../db/database.js';
import { processGameZip } from '../services/zipService.js';
import { recordGameIssue } from '../services/issueService.js';
import { runAutomatedVerification } from '../services/verifyService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, '../../uploads');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const toCleanSlug = (val) =>
  String(val || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const normalizeFeedItem = (raw) => {
  const title = (raw.title || raw.name || '').trim();
  const url = (raw.url || raw.game_url || raw.embed || raw.game_path || '').trim();
  if (!title || !/^https?:\/\//i.test(url)) return null;

  const slug = toCleanSlug(title);
  const orientation =
    Number(raw.height) > Number(raw.width) ? 'Portrait' : 'Landscape';

  return {
    title,
    slug,
    description: (raw.description || '').trim(),
    instructions: (raw.instructions || '').trim(),
    category: (raw.category || 'Arcade').trim(),
    tags: Array.isArray(raw.tags) ? raw.tags.join(', ') : String(raw.tags || ''),
    thumb: (raw.thumb || raw.thumbnail || raw.image || '').trim(),
    url,
    orientation,
    developer: (raw.author || raw.developer || 'HTML5 Studio').trim(),
  };
};

const ensureUniqueSlug = (baseSlug) => {
  let slug = baseSlug || `game-${Date.now()}`;
  let idx = 2;
  while (db.prepare('SELECT id FROM games WHERE slug = ?').get(slug)) {
    slug = `${baseSlug}-${idx++}`;
  }
  return slug;
};

const findOrCreateCategoryId = (categoryName) => {
  const cleanName = (categoryName || '').trim();
  if (!cleanName) return null;
  const slug = toCleanSlug(cleanName);
  let row = db.prepare('SELECT id FROM categories WHERE slug = ? OR LOWER(name) = LOWER(?)').get(slug, cleanName);
  if (row) return row.id;

  const res = db
    .prepare('INSERT INTO categories (name, slug, icon, description) VALUES (?, ?, ?, ?)')
    .run(cleanName, slug, '', `${cleanName} browser games`);
  return Number(res.lastInsertRowid);
};

export default async function autofetchRoutes(fastify, options) {
  // 1. Preview importable games from GameMonetize Public Feed or Custom JSON Feed
  fastify.post('/autofetch/preview', async (request, reply) => {
    const { provider = 'gamemonetize', category = '', count = 20, feedUrl = '' } = request.body || {};
    const limit = Math.min(Math.max(Number(count) || 20, 1), 60);

    let targetUrl = '';
    if (provider === 'gamemonetize') {
      const fetchNum = category && category !== 'all' ? Math.min(Math.max(limit * 4, 60), 100) : limit;
      const params = new URLSearchParams({ format: '0', num: String(fetchNum) });
      targetUrl = `https://gamemonetize.com/feed.php?${params.toString()}`;
    } else if (provider === 'custom_json') {
      if (!/^https?:\/\//i.test(feedUrl)) {
        return reply.code(400).send({ success: false, message: 'Provide a valid http(s) JSON feed URL.' });
      }
      targetUrl = feedUrl.trim();
    } else {
      return reply.code(400).send({ success: false, message: 'Unsupported feed provider.' });
    }

    try {
      const res = await fetch(targetUrl, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) {
        return reply.code(502).send({ success: false, message: `Feed returned HTTP ${res.status}` });
      }
      const data = await res.json();
      const rawList = Array.isArray(data) ? data : (data.games || data.items || []);

      const existingSlugs = new Set(db.prepare('SELECT slug FROM games').all().map((g) => g.slug));

      let items = rawList
        .map(normalizeFeedItem)
        .filter(Boolean)
        .map((item) => ({
          ...item,
          already_imported: existingSlugs.has(item.slug),
        }));

      if (category && category !== 'all') {
        const catLower = category.toLowerCase();
        items = items
          .filter((item) =>
            item.category.toLowerCase().includes(catLower) ||
            item.tags.toLowerCase().includes(catLower)
          )
          .slice(0, limit);
      }

      return { success: true, items, total: items.length };
    } catch (err) {
      return reply.code(502).send({
        success: false,
        message: `Failed to fetch catalog: ${err.message}`,
      });
    }
  });

  // 2. Auto-Import from Feed (0 MB Embed) OR Direct Remote ZIP URL, then Auto-Verify immediately
  fastify.post('/autofetch/import', async (request, reply) => {
    const body = request.body || {};
    const mode = body.mode || 'embed'; // 'embed' | 'zip_url'
    const title = (body.title || '').trim();

    if (!title) {
      return reply.code(400).send({ success: false, message: 'Game title is required.' });
    }

    const slug = ensureUniqueSlug(toCleanSlug(body.slug || title));

    try {
      let gamePath = '';
      let sizeKb = 0;
      let findings = [];
      let sourceType = 'embed';
      let sourceUrl = (body.url || '').trim();

      if (mode === 'zip_url') {
        const zipUrl = (body.zipUrl || '').trim();
        if (!/^https?:\/\//i.test(zipUrl)) {
          return reply.code(400).send({ success: false, message: 'Valid http(s) ZIP URL is required.' });
        }

        const zipRes = await fetch(zipUrl, { signal: AbortSignal.timeout(30000) });
        if (!zipRes.ok) {
          return reply.code(400).send({ success: false, message: `Failed to download ZIP (HTTP ${zipRes.status})` });
        }
        const arrayBuf = await zipRes.arrayBuffer();
        const zipBuffer = Buffer.from(arrayBuf);

        sourceType = zipUrl.includes('itch') ? 'itch' : 'zip';
        sourceUrl = zipUrl;
        const processed = await processGameZip(zipBuffer, slug);
        gamePath = processed.gamePath;
        sizeKb = processed.sizeKb || 0;
        findings = processed.findings || [];
      } else {
        if (!/^https?:\/\//i.test(sourceUrl)) {
          return reply.code(400).send({ success: false, message: 'Valid http(s) Embed URL is required.' });
        }
        gamePath = sourceUrl;
        sizeKb = 0;
        sourceType = 'embed';
      }

      // Download remote thumbnail locally if provided & lightweight (keeps UI fast and resilient)
      let thumbnailPath = '';
      if (body.thumb && /^https?:\/\//i.test(body.thumb)) {
        try {
          const thumbRes = await fetch(body.thumb, { signal: AbortSignal.timeout(5000) });
          if (thumbRes.ok) {
            const buf = Buffer.from(await thumbRes.arrayBuffer());
            if (buf.length > 0 && buf.length < 3 * 1024 * 1024) {
              const ext = path.extname(new URL(body.thumb).pathname) || '.jpg';
              const safeExt = /\.(png|jpg|jpeg|webp|gif)$/i.test(ext) ? ext : '.jpg';
              const fileName = `thumb_${Date.now()}_${Math.floor(Math.random() * 1000)}${safeExt}`;
              fs.writeFileSync(path.join(uploadsDir, fileName), buf);
              thumbnailPath = `/uploads/${fileName}`;
            }
          }
        } catch {
          thumbnailPath = body.thumb;
        }
      }

      const categoryId = body.category_id
        ? Number(body.category_id)
        : findOrCreateCategoryId(body.category || 'Arcade');

      const controls = body.instructions
        ? JSON.stringify([{ keys: 'Controls', action: body.instructions.slice(0, 140) }])
        : '[]';

      const result = db.prepare(`
        INSERT INTO games (
          title, slug, description, developer, release_date, game_engine,
          platforms, orientation, tags, controls, source_type, source_url,
          category_id, thumbnail, game_path, status, size_kb
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'testing', ?)
      `).run(
        title,
        slug,
        body.description || '',
        body.developer || 'HTML5 Studio',
        new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
        'HTML5 / WebGL',
        'Browser (Desktop, Mobile, Tablet)',
        body.orientation || 'Landscape',
        body.tags || '',
        controls,
        sourceType,
        sourceUrl,
        categoryId,
        thumbnailPath,
        gamePath,
        sizeKb
      );

      const newGameId = Number(result.lastInsertRowid);
      if (categoryId) {
        db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) VALUES (?, ?)').run(newGameId, categoryId);
      }

      for (const f of findings) {
        recordGameIssue({ gameId: newGameId, slug, ...f });
      }

      // Run automated pre-test verification immediately
      const verification = await runAutomatedVerification(newGameId);

      const createdGame = db.prepare('SELECT * FROM games WHERE id = ?').get(newGameId);

      return {
        success: true,
        message: `Imported "${title}" and ran automated verification (${verification.verification_status}). Ready for final manual test!`,
        game: createdGame,
        verification,
      };
    } catch (err) {
      return reply.code(400).send({ success: false, message: err.message });
    }
  });
}
