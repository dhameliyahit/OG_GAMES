import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import db from '../db/database.js';
import { processGameZip } from '../services/zipService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, '../../uploads');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const parseCategoryIds = (raw) => {
  if (!raw) return [];
  try {
    if (typeof raw === 'string') {
      return raw.split(',').map((id) => Number(id.trim())).filter(Boolean);
    }
    if (Array.isArray(raw)) {
      return raw.map(Number).filter(Boolean);
    }
  } catch {
    return [];
  }
  return [];
};

const normalizeControlsJson = (raw) => {
  if (!raw) return '[]';
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? JSON.stringify(parsed) : '[]';
    } catch {
      return '[]';
    }
  }
  return Array.isArray(raw) ? JSON.stringify(raw) : '[]';
};

const toCleanSlug = (value) =>
  String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const GAME_SELECT = `
  SELECT 
    g.*, 
    COALESCE(GROUP_CONCAT(c.name, ', '), '') as category_names,
    COALESCE(GROUP_CONCAT(c.slug, ','), '') as category_slugs,
    COALESCE(GROUP_CONCAT(c.id, ','), '') as category_ids
  FROM games g 
  LEFT JOIN game_categories gc ON g.id = gc.game_id
  LEFT JOIN categories c ON gc.category_id = c.id
`;

export default async function gameRoutes(fastify, options) {
  // GET all games (supports ?status=, ?category=, ?q=, ?sort=)
  fastify.get('/games', async (request, reply) => {
    const { status, category, q, sort } = request.query || {};
    let query = GAME_SELECT;
    const whereClauses = [];
    const params = [];

    if (status && status !== 'all') {
      whereClauses.push('g.status = ?');
      params.push(status);
    }

    if (q && q.trim()) {
      const term = `%${q.trim().toLowerCase()}%`;
      whereClauses.push('(LOWER(g.title) LIKE ? OR LOWER(g.description) LIKE ? OR LOWER(g.tags) LIKE ?)');
      params.push(term, term, term);
    }

    if (whereClauses.length > 0) {
      query += ' WHERE ' + whereClauses.join(' AND ');
    }

    query += ' GROUP BY g.id';

    if (sort === 'popular') {
      query += ' ORDER BY g.plays_count DESC, g.likes_count DESC, g.created_at DESC';
    } else {
      query += ' ORDER BY g.is_featured DESC, g.created_at DESC';
    }

    let games = db.prepare(query).all(...params);

    if (category && category !== 'all') {
      const catTerm = category.toLowerCase().trim();
      games = games.filter((g) => {
        const slugs = (g.category_slugs || '').toLowerCase().split(',').map((s) => s.trim());
        const names = (g.category_names || '').toLowerCase().split(',').map((s) => s.trim());
        const tags = (g.tags || '').toLowerCase().split(',').map((s) => s.trim());
        return slugs.includes(catTerm) || names.includes(catTerm) || tags.includes(catTerm);
      });
    }

    return { success: true, games };
  });

  // GET single game by ID or slug
  fastify.get('/games/:identifier', async (request, reply) => {
    const { identifier } = request.params;
    const isNum = /^\d+$/.test(identifier);
    const query = `
      ${GAME_SELECT}
      WHERE ${isNum ? 'g.id = ?' : 'g.slug = ?'}
      GROUP BY g.id
    `;

    const game = db.prepare(query).get(identifier);
    if (!game) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }
    return { success: true, game };
  });

  // POST upload game ZIP and full metadata
  fastify.post('/games/upload', async (request, reply) => {
    const parts = request.parts();
    const fields = {};
    let zipBuffer = null;
    let thumbnailName = '';

    for await (const part of parts) {
      if (part.type === 'file') {
        const fileBuffer = await part.toBuffer();
        if (part.fieldname === 'gameZip') {
          zipBuffer = fileBuffer;
        } else if (part.fieldname === 'thumbnail' && fileBuffer.length > 0) {
          const ext = path.extname(part.filename) || '.png';
          thumbnailName = `thumb_${Date.now()}${ext}`;
          fs.writeFileSync(path.join(uploadsDir, thumbnailName), fileBuffer);
        }
      } else {
        fields[part.fieldname] = part.value;
      }
    }

    const {
      title,
      description,
      developer,
      release_date,
      game_engine,
      platforms,
      orientation,
      tags,
      controls,
      source_type,
      source_url,
      likes_count,
      plays_count,
      is_featured,
    } = fields;

    const cleanSourceType = ['zip', 'itch', 'httrack', 'embed'].includes(source_type)
      ? source_type
      : 'zip';
    const cleanSourceUrl = (source_url || '').trim();

    if (!title) {
      return reply.code(400).send({
        success: false,
        message: 'Game title is required.'
      });
    }

    if (cleanSourceType === 'embed') {
      if (!/^https?:\/\//i.test(cleanSourceUrl)) {
        return reply.code(400).send({
          success: false,
          message: 'A valid http(s) Embed / Game URL is required for external embed source.'
        });
      }
    } else if (!zipBuffer) {
      return reply.code(400).send({
        success: false,
        message: 'A valid HTML5 ZIP file is required.'
      });
    }

    const categoryIds = parseCategoryIds(fields.category_ids);
    const slug = toCleanSlug(fields.slug || title);

    if (!slug) {
      return reply.code(400).send({ success: false, message: 'Invalid game title/slug.' });
    }

    const existing = db.prepare('SELECT id FROM games WHERE slug = ?').get(slug);
    if (existing) {
      return reply.code(400).send({
        success: false,
        message: `A game with slug "${slug}" already exists. Choose a different title or slug.`
      });
    }

    try {
      // 1. Extract and auto-heal ZIP (or use external embed URL)
      const gamePath = cleanSourceType === 'embed'
        ? cleanSourceUrl
        : await processGameZip(zipBuffer, slug);

      // 2. Insert into games table with status 'testing'
      const stmt = db.prepare(`
        INSERT INTO games (
          title, slug, description, developer, release_date, game_engine,
          platforms, orientation, tags, controls, source_type, source_url,
          category_id, thumbnail, game_path, status, plays_count, likes_count, is_featured
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'testing', ?, ?, ?)
      `);

      const firstCatId = categoryIds.length > 0 ? categoryIds[0] : null;
      const initialPlays = Math.max(0, Number(plays_count || 0) || 0);
      const initialLikes = Math.max(0, Number(likes_count || 0) || 0);

      const result = stmt.run(
        title.trim(),
        slug,
        description || '',
        developer || '',
        release_date || '',
        game_engine || 'HTML5 / Canvas',
        platforms || 'Browser (Desktop, Mobile, Tablet)',
        orientation || 'Landscape',
        tags || '',
        normalizeControlsJson(controls),
        cleanSourceType,
        cleanSourceUrl,
        firstCatId,
        thumbnailName ? `/uploads/${thumbnailName}` : '',
        gamePath,
        initialPlays,
        initialLikes,
        is_featured === 'true' || is_featured === '1' || is_featured === true ? 1 : 0
      );

      const newGameId = Number(result.lastInsertRowid);

      // 3. Associate categories
      if (categoryIds.length > 0) {
        const insertGameCat = db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) VALUES (?, ?)');
        for (const catId of categoryIds) {
          insertGameCat.run(newGameId, catId);
        }
      }

      return {
        success: true,
        message: 'Game uploaded and verified successfully! Ready for admin testing.',
        game: {
          id: newGameId,
          title: title.trim(),
          slug,
          gamePath,
          categoryIds,
          status: 'testing'
        }
      };
    } catch (err) {
      return reply.code(400).send({ success: false, message: err.message });
    }
  });

  // PUT update existing game details & metadata (supports multipart with optional new thumbnail or JSON)
  fastify.put('/games/:id', async (request, reply) => {
    const { id } = request.params;
    const existing = db.prepare('SELECT * FROM games WHERE id = ?').get(id);
    if (!existing) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }

    let fields = {};
    let newThumbnailPath = existing.thumbnail;

    if (request.isMultipart()) {
      const parts = request.parts();
      for await (const part of parts) {
        if (part.type === 'file') {
          const fileBuffer = await part.toBuffer();
          if (part.fieldname === 'thumbnail' && fileBuffer.length > 0) {
            // Remove old thumbnail from disk
            if (existing.thumbnail && existing.thumbnail.startsWith('/uploads/')) {
              const oldFile = path.join(uploadsDir, existing.thumbnail.replace('/uploads/', ''));
              if (fs.existsSync(oldFile)) {
                try { fs.unlinkSync(oldFile); } catch {}
              }
            }
            const ext = path.extname(part.filename) || '.png';
            const fileName = `thumb_${Date.now()}${ext}`;
            fs.writeFileSync(path.join(uploadsDir, fileName), fileBuffer);
            newThumbnailPath = `/uploads/${fileName}`;
          }
        } else {
          fields[part.fieldname] = part.value;
        }
      }
    } else {
      fields = request.body || {};
    }

    const title = (fields.title ?? existing.title).trim();
    if (!title) {
      return reply.code(400).send({ success: false, message: 'Game title is required.' });
    }

    const hasCategoriesField = Object.prototype.hasOwnProperty.call(fields, 'category_ids');
    const categoryIds = hasCategoriesField ? parseCategoryIds(fields.category_ids) : null;
    const firstCatId = categoryIds
      ? (categoryIds.length > 0 ? categoryIds[0] : null)
      : existing.category_id;

    const isFeaturedVal = Object.prototype.hasOwnProperty.call(fields, 'is_featured')
      ? (fields.is_featured === 'true' || fields.is_featured === '1' || fields.is_featured === true || fields.is_featured === 1 ? 1 : 0)
      : existing.is_featured;

    const nextSourceType = fields.source_type ?? existing.source_type ?? 'zip';
    const nextSourceUrl = fields.source_url !== undefined ? String(fields.source_url).trim() : (existing.source_url || '');
    const nextGamePath = nextSourceType === 'embed' && /^https?:\/\//i.test(nextSourceUrl)
      ? nextSourceUrl
      : (fields.game_path && String(fields.game_path).trim() ? String(fields.game_path).trim() : existing.game_path);
    const nextPlays = fields.plays_count !== undefined && fields.plays_count !== ''
      ? Math.max(0, Number(fields.plays_count) || 0)
      : existing.plays_count;
    const nextLikes = fields.likes_count !== undefined && fields.likes_count !== ''
      ? Math.max(0, Number(fields.likes_count) || 0)
      : existing.likes_count;

    db.prepare(`
      UPDATE games SET
        title = ?,
        description = ?,
        developer = ?,
        release_date = ?,
        game_engine = ?,
        platforms = ?,
        orientation = ?,
        tags = ?,
        controls = ?,
        source_type = ?,
        source_url = ?,
        game_path = ?,
        plays_count = ?,
        likes_count = ?,
        category_id = ?,
        thumbnail = ?,
        is_featured = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      title,
      fields.description ?? existing.description,
      fields.developer ?? existing.developer,
      fields.release_date ?? existing.release_date,
      fields.game_engine ?? existing.game_engine,
      fields.platforms ?? existing.platforms,
      fields.orientation ?? existing.orientation,
      fields.tags ?? existing.tags,
      Object.prototype.hasOwnProperty.call(fields, 'controls')
        ? normalizeControlsJson(fields.controls)
        : existing.controls,
      nextSourceType,
      nextSourceUrl,
      nextGamePath,
      nextPlays,
      nextLikes,
      firstCatId,
      newThumbnailPath,
      isFeaturedVal,
      id
    );

    if (categoryIds !== null) {
      db.prepare('DELETE FROM game_categories WHERE game_id = ?').run(id);
      const insertGameCat = db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) VALUES (?, ?)');
      for (const catId of categoryIds) {
        insertGameCat.run(id, catId);
      }
    }

    const updated = db.prepare(`${GAME_SELECT} WHERE g.id = ? GROUP BY g.id`).get(id);
    return { success: true, message: 'Game details updated successfully.', game: updated };
  });

  // PATCH update game status (draft -> testing -> published -> archived)
  fastify.patch('/games/:id/status', async (request, reply) => {
    const { id } = request.params;
    const { status } = request.body || {};

    const validStatuses = ['draft', 'testing', 'published', 'archived'];
    if (!validStatuses.includes(status)) {
      return reply.code(400).send({
        success: false,
        message: `Status must be one of: ${validStatuses.join(', ')}`
      });
    }

    const stmt = db.prepare('UPDATE games SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
    const result = stmt.run(status, id);

    if (result.changes === 0) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }

    return { success: true, message: `Game status changed to "${status}".` };
  });

  // POST increment play count when user opens/plays game
  fastify.post('/games/:slug/play', async (request, reply) => {
    const { slug } = request.params;
    const result = db.prepare('UPDATE games SET plays_count = plays_count + 1 WHERE slug = ?').run(slug);
    if (result.changes === 0) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }
    const row = db.prepare('SELECT plays_count FROM games WHERE slug = ?').get(slug);
    return { success: true, plays_count: row.plays_count };
  });

  // POST like / dislike reaction counter
  fastify.post('/games/:slug/react', async (request, reply) => {
    const { slug } = request.params;
    const { action } = request.body || {};
    const game = db.prepare('SELECT id, likes_count, dislikes_count FROM games WHERE slug = ?').get(slug);
    if (!game) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }

    let likesDelta = 0;
    let dislikesDelta = 0;

    switch (action) {
      case 'like':
        likesDelta = 1;
        break;
      case 'unlike':
        likesDelta = -1;
        break;
      case 'dislike':
        dislikesDelta = 1;
        break;
      case 'undislike':
        dislikesDelta = -1;
        break;
      case 'switch_to_like':
        likesDelta = 1;
        dislikesDelta = -1;
        break;
      case 'switch_to_dislike':
        likesDelta = -1;
        dislikesDelta = 1;
        break;
      default:
        return reply.code(400).send({ success: false, message: 'Invalid reaction action.' });
    }

    db.prepare(`
      UPDATE games
      SET
        likes_count = MAX(0, COALESCE(likes_count, 0) + ?),
        dislikes_count = MAX(0, COALESCE(dislikes_count, 0) + ?)
      WHERE id = ?
    `).run(likesDelta, dislikesDelta, game.id);

    const updated = db.prepare('SELECT likes_count, dislikes_count FROM games WHERE id = ?').get(game.id);
    return {
      success: true,
      likes_count: updated.likes_count,
      dislikes_count: updated.dislikes_count
    };
  });

  // DELETE a game (removes from database AND deletes game folder + thumbnail on disk)
  fastify.delete('/games/:id', async (request, reply) => {
    const { id } = request.params;
    const game = db.prepare('SELECT * FROM games WHERE id = ?').get(id);

    if (!game) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }

    // 1. Delete extracted game folder from disk
    if (game.slug) {
      const gameDiskPath = path.resolve(__dirname, '../../../client/public/games', game.slug);
      if (fs.existsSync(gameDiskPath)) {
        try {
          fs.rmSync(gameDiskPath, { recursive: true, force: true });
        } catch (e) {
          console.warn('Could not delete game directory:', e.message);
        }
      }
    }

    // 2. Delete thumbnail from disk if exists
    if (game.thumbnail && game.thumbnail.startsWith('/uploads/')) {
      const thumbFile = game.thumbnail.replace('/uploads/', '');
      const thumbPath = path.join(uploadsDir, thumbFile);
      if (fs.existsSync(thumbPath)) {
        try {
          fs.unlinkSync(thumbPath);
        } catch (e) {
          console.warn('Could not delete thumbnail:', e.message);
        }
      }
    }

    // 3. Delete from database
    db.prepare('DELETE FROM game_categories WHERE game_id = ?').run(id);
    db.prepare('DELETE FROM games WHERE id = ?').run(id);

    return { success: true, message: `Game "${game.title}" and its files were deleted completely.` };
  });
}
