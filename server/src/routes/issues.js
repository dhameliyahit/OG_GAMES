import db from '../db/database.js';
import { recordGameIssue, recalculateGameHealth } from '../services/issueService.js';
import { runAutomatedVerification } from '../services/verifyService.js';
import { healAndAuditExistingGame } from '../services/zipService.js';
import { requireAdmin } from '../utils/authToken.js';

export default async function issueRoutes(fastify, options) {
  // GET all tracked game issues with summary stats (optional ?game_id=, ?status=)
  fastify.get('/issues', { preHandler: requireAdmin }, async (request) => {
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
  fastify.patch('/issues/:id', { preHandler: requireAdmin }, async (request, reply) => {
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

  // POST full health & verification sweep across ALL games
  fastify.post('/issues/scan-all', { preHandler: requireAdmin }, async () => {
    const allGames = db.prepare('SELECT id, slug, title, source_type FROM games ORDER BY id ASC').all();
    let healthy = 0;
    let healed = 0;
    let needsFix = 0;

    for (const g of allGames) {
      if (g.source_type !== 'embed') {
        healAndAuditExistingGame(g.slug);
      }
      await runAutomatedVerification(g.id);
      const health = recalculateGameHealth(g.id);
      if (health === 'needs_fix') needsFix += 1;
      else if (health === 'healed') healed += 1;
      else healthy += 1;
    }

    return {
      success: true,
      message: `Full health sweep completed across ${allGames.length} games (${healthy} healthy, ${healed} healed, ${needsFix} need fix).`,
      scanned: allGames.length,
      healthy,
      healed,
      needs_fix: needsFix,
    };
  });

  // DELETE issue record
  fastify.delete('/issues/:id', { preHandler: requireAdmin }, async (request, reply) => {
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
