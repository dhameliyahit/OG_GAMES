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

export default async function gameRoutes(fastify, options) {
  // GET all games (with optional ?status=published / testing / draft)
  fastify.get('/games', async (request, reply) => {
    const { status } = request.query;
    let query = `
      SELECT 
        g.*, 
        COALESCE(GROUP_CONCAT(c.name, ', '), '') as category_names,
        COALESCE(GROUP_CONCAT(c.id, ','), '') as category_ids
      FROM games g 
      LEFT JOIN game_categories gc ON g.id = gc.game_id
      LEFT JOIN categories c ON gc.category_id = c.id
    `;
    const params = [];

    if (status && status !== 'all') {
      query += ' WHERE g.status = ?';
      params.push(status);
    }

    query += ' GROUP BY g.id ORDER BY g.created_at DESC';

    const games = db.prepare(query).all(...params);
    return { success: true, games };
  });

  // GET single game by ID or slug
  fastify.get('/games/:identifier', async (request, reply) => {
    const { identifier } = request.params;
    const isNum = !isNaN(identifier);
    const query = `
      SELECT 
        g.*, 
        COALESCE(GROUP_CONCAT(c.name, ', '), '') as category_names,
        COALESCE(GROUP_CONCAT(c.id, ','), '') as category_ids
      FROM games g 
      LEFT JOIN game_categories gc ON g.id = gc.game_id
      LEFT JOIN categories c ON gc.category_id = c.id
      WHERE ${isNum ? 'g.id = ?' : 'g.slug = ?'}
      GROUP BY g.id
    `;
    
    const game = db.prepare(query).get(identifier);
    if (!game) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }
    return { success: true, game };
  });

  // POST upload game ZIP and metadata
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
        } else if (part.fieldname === 'thumbnail') {
          const ext = path.extname(part.filename) || '.png';
          thumbnailName = `thumb_${Date.now()}${ext}`;
          fs.writeFileSync(path.join(uploadsDir, thumbnailName), fileBuffer);
        }
      } else {
        fields[part.fieldname] = part.value;
      }
    }

    const { title, description, is_featured } = fields;
    if (!title || !zipBuffer) {
      return reply.code(400).send({ 
        success: false, 
        message: 'Game title and a valid ZIP file are required.' 
      });
    }

    // Parse multiple category IDs
    let categoryIds = [];
    if (fields.category_ids) {
      try {
        categoryIds = typeof fields.category_ids === 'string'
          ? fields.category_ids.split(',').map(id => Number(id.trim())).filter(Boolean)
          : Array.isArray(fields.category_ids) ? fields.category_ids.map(Number) : [];
      } catch {
        categoryIds = [];
      }
    }

    // Auto-generate clean slug
    const slug = (fields.slug || title)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    try {
      // 1. Process ZIP and verify index.html
      const gamePath = await processGameZip(zipBuffer, slug);

      // 2. Insert into games table with status 'testing'
      const stmt = db.prepare(`
        INSERT INTO games (title, slug, description, category_id, thumbnail, game_path, status, is_featured)
        VALUES (?, ?, ?, ?, ?, ?, 'testing', ?)
      `);

      const firstCatId = categoryIds.length > 0 ? categoryIds[0] : null;

      const result = stmt.run(
        title,
        slug,
        description || '',
        firstCatId,
        thumbnailName ? `/uploads/${thumbnailName}` : '',
        gamePath,
        is_featured ? 1 : 0
      );

      const newGameId = Number(result.lastInsertRowid);

      // 3. Associate all selected categories in game_categories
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
          title,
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
