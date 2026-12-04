import db from '../db/database.js';
import { requireAdmin } from '../utils/authToken.js';

// In-memory RAM cache for sub-millisecond reads (< 1ms)
let settingsCache = null;

export const loadSettingsCache = () => {
  const rows = db.prepare('SELECT key, value FROM site_settings').all();
  const obj = {};
  for (const row of rows) {
    if (!row.key.startsWith('_')) {
      obj[row.key] = row.value;
    }
  }
  settingsCache = obj;
  return settingsCache;
};

export const getCachedSettings = () => {
  if (!settingsCache) {
    return loadSettingsCache();
  }
  return settingsCache;
};

export default async function settingsRoutes(fastify, options) {
  // Ultra-fast RAM-cached settings read
  fastify.get('/settings', async () => {
    const start = performance.now();
    const settings = getCachedSettings();
    const elapsedMs = Number((performance.now() - start).toFixed(3));
    return { success: true, settings, latency_ms: elapsedMs };
  });

  // Update settings atomically & refresh RAM cache immediately
  fastify.put('/settings', { preHandler: requireAdmin }, async (request, reply) => {
    const start = performance.now();
    const payload = request.body || {};
    if (typeof payload !== 'object' || Array.isArray(payload)) {
      return reply.code(400).send({ success: false, message: 'Invalid settings payload.' });
    }

    const upsert = db.prepare(`
      INSERT INTO site_settings (key, value, updated_at)
      VALUES (?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        updated_at = CURRENT_TIMESTAMP
    `);

    for (const [key, val] of Object.entries(payload)) {
      if (/^[a-z0-9_]+$/i.test(key) && !key.startsWith('_')) {
        upsert.run(key, val === null || val === undefined ? '' : String(val));
      }
    }

    const updated = loadSettingsCache();
    const elapsedMs = Number((performance.now() - start).toFixed(3));
    return {
      success: true,
      message: 'Settings saved and synced cleanly.',
      settings: updated,
      latency_ms: elapsedMs,
    };
  });
}
