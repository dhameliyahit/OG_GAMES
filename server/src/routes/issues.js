import db from '../db/database.js';
import { recordGameIssue, recalculateGameHealth } from '../services/issueService.js';

export default async function issueRoutes(fastify, options) {
  // GET all tracked game issues with summary stats (optional ?game_id=, ?status=)
  fastify.get('/issues', async (request) => {
    const { game_id, status } = request.query || {};
    const where = [];
    const params = [];

    if (game_id) {
      where.push('gi.game_id = ?');
      params.push(Number(game_id));
    }
    if (status && status !== 'all') {
      where.push('gi.status = ?');
      params.push(status);
    }

    let query = `
      SELECT
        gi.*,
        g.title as game_title,
        g.game_path as game_path,
        g.health_status as game_health_status,
        g.status as game_status
      FROM game_issues gi
      INNER JOIN games g ON gi.game_id = g.id
    `;
    if (where.length > 0) {
      query += ' WHERE ' + where.join(' AND ');
    }
    query += " ORDER BY CASE gi.status WHEN 'open' THEN 0 WHEN 'auto_fixed' THEN 1 ELSE 2 END, gi.last_seen_at DESC";

    const issues = db.prepare(query).all(...params);
    const summary = db.prepare(`
      SELECT
        SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) as open_count,
        SUM(CASE WHEN status = 'auto_fixed' THEN 1 ELSE 0 END) as auto_fixed_count,
        SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved_count
      FROM game_issues
    `).get();

    return {
      success: true,
      issues,
      summary: {
        open: summary?.open_count || 0,
        auto_fixed: summary?.auto_fixed_count || 0,
        resolved: summary?.resolved_count || 0,
      },
    };
  });

  // POST runtime / user error telemetry for a game by slug
  fastify.post('/games/:slug/issues', async (request, reply) => {
    const { slug } = request.params;
    const game = db.prepare('SELECT id, slug FROM games WHERE slug = ?').get(slug);
    if (!game) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }

    let body = request.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    body = body || {};

    const issueId = recordGameIssue({
      gameId: game.id,
      slug: game.slug,
      source: body.source || 'runtime',
      severity: body.severity || 'error',
      issue_type: body.issue_type || 'runtime_error',
      message: body.message || 'Runtime error detected',
      asset_url: body.asset_url || '',
      solution: body.solution || '',
      status: body.status || 'open',
    });

    return { success: true, issue_id: issueId };
  });

  // PATCH update issue status (mark resolved / reopen) or custom solution note
  fastify.patch('/issues/:id', async (request, reply) => {
    const { id } = request.params;
    const existing = db.prepare('SELECT * FROM game_issues WHERE id = ?').get(id);
    if (!existing) {
      return reply.code(404).send({ success: false, message: 'Issue not found.' });
    }

    const { status, solution } = request.body || {};
    const valid = ['open', 'auto_fixed', 'resolved'];
    const nextStatus = status && valid.includes(status) ? status : existing.status;
    const nextSolution = solution !== undefined ? String(solution) : existing.solution;

    db.prepare(`
      UPDATE game_issues
      SET status = ?, solution = ?, last_seen_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(nextStatus, nextSolution, id);

    const gameHealth = recalculateGameHealth(existing.game_id);
    return { success: true, status: nextStatus, game_health_status: gameHealth };
  });

  // DELETE issue record
  fastify.delete('/issues/:id', async (request, reply) => {
    const { id } = request.params;
    const existing = db.prepare('SELECT game_id FROM game_issues WHERE id = ?').get(id);
    if (!existing) {
      return reply.code(404).send({ success: false, message: 'Issue not found.' });
    }

    db.prepare('DELETE FROM game_issues WHERE id = ?').run(id);
    const gameHealth = recalculateGameHealth(existing.game_id);
    return { success: true, game_health_status: gameHealth };
  });
}
