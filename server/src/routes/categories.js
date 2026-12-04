import db from '../db/database.js';
import { matchCategoriesForGame } from '../services/categoryMatcher.js';
import { requireAdmin } from '../utils/authToken.js';

export default async function categoryRoutes(fastify, options) {
  // Get all categories with game counts
  fastify.get('/categories', async (request, reply) => {
    const categories = db.prepare(`
      SELECT c.*, COUNT(gc.game_id) as games_count
      FROM categories c
      LEFT JOIN game_categories gc ON c.id = gc.category_id
      GROUP BY c.id
      ORDER BY c.name ASC
    `).all();
    return { success: true, categories };
  });

  // Create new category
  fastify.post('/categories', { preHandler: requireAdmin }, async (request, reply) => {
    let { name, slug, description } = request.body || {};
    if (!name || !name.trim()) {
      return reply.code(400).send({ success: false, message: 'Category name is required.' });
    }

    name = name.trim();
    if (!slug || !slug.trim()) {
      slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    } else {
      slug = slug.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
    }

    try {
      const stmt = db.prepare('INSERT INTO categories (name, slug, icon, description) VALUES (?, ?, ?, ?)');
      const result = stmt.run(name, slug, '', description || '');
      const newCategory = { id: Number(result.lastInsertRowid), name, slug, description: description || '', games_count: 0 };
      return { success: true, category: newCategory };
    } catch (err) {
      if (err.message.includes('UNIQUE')) {
        return reply.code(400).send({ success: false, message: `Category slug "${slug}" already exists.` });
      }
      return reply.code(400).send({ success: false, message: err.message });
    }
  });

  // Delete category
  fastify.delete('/categories/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = request.params;
    try {
      db.prepare('DELETE FROM game_categories WHERE category_id = ?').run(id);
      db.prepare('DELETE FROM categories WHERE id = ?').run(id);
      return { success: true, message: 'Category deleted successfully.' };
    } catch (err) {
      return reply.code(400).send({ success: false, message: err.message });
    }
  });

  // Suggest matching existing DB categories for any title / description / tags / category string
  fastify.post('/categories/suggest', { preHandler: requireAdmin }, async (request) => {
    const { title = '', description = '', tags = '', category = '' } = request.body || {};
    const result = matchCategoriesForGame({ title, description, tags, category });
    return { success: true, ...result };
  });
}
