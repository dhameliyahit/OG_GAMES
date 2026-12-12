import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import db from '../db/database.js';
import { processGameZip, healAndAuditExistingGame } from '../services/zipService.js';
import { recordGameIssue, clearAuditIssuesForGame, recalculateGameHealth } from '../services/issueService.js';
import { runAutomatedVerification } from '../services/verifyService.js';
import { matchCategoriesForGame, scoreAndFilterGamesByQuery } from '../services/categoryMatcher.js';
import { generateSeoGameDraft, countWords, getStarterLikesForGame, hasSourceLeakOrBoilerplate, cleanSourceProse } from '../services/seoContentService.js';
import { isAdminRequest, requireAdmin } from '../utils/authToken.js';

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
    COALESCE((
      SELECT GROUP_CONCAT(name, ', ')
      FROM (SELECT c.name FROM game_categories gc2 JOIN categories c ON gc2.category_id = c.id WHERE gc2.game_id = g.id ORDER BY c.id)
    ), '') as category_names,
    COALESCE((
      SELECT GROUP_CONCAT(slug, ',')
      FROM (SELECT c.slug FROM game_categories gc2 JOIN categories c ON gc2.category_id = c.id WHERE gc2.game_id = g.id ORDER BY c.id)
    ), '') as category_slugs,
    COALESCE((
      SELECT GROUP_CONCAT(id, ',')
      FROM (SELECT c.id FROM game_categories gc2 JOIN categories c ON gc2.category_id = c.id WHERE gc2.game_id = g.id ORDER BY c.id)
    ), '') as category_ids,
    (SELECT COUNT(*) FROM game_issues gi WHERE gi.game_id = g.id AND gi.status = 'open') as open_issues_count,
    (SELECT COUNT(*) FROM game_issues gi WHERE gi.game_id = g.id AND gi.status = 'auto_fixed') as fixed_issues_count
  FROM games g 
`;

const assignBestCategoriesToGame = (game, dbCategories) => {
  const matched = matchCategoriesForGame(
    {
      title: game.title,
      description: game.description,
      tags: game.tags,
      category: game.category_names,
    },
    dbCategories
  );
  if (Array.isArray(matched.matchedIds) && matched.matchedIds.length > 0) {
    const linkStmt = db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) VALUES (?, ?)');
    for (const cid of matched.matchedIds) {
      linkStmt.run(game.id, cid);
    }
    if (!game.category_id) {
      db.prepare('UPDATE games SET category_id = ? WHERE id = ?').run(matched.matchedIds[0], game.id);
    }
  }
  return matched;
};

const applySeoUpgradeToGame = (game, dbCategories, options = {}) => {
  const shouldRewriteOriginal = Boolean(options.rewriteOriginal) || hasSourceLeakOrBoilerplate(game.description);
  const draft = generateSeoGameDraft(game, dbCategories, { rewriteOriginal: shouldRewriteOriginal });
  const nextTitle = draft.suggestedTitle || game.title;
  const nextControls =
    !game.controls || game.controls === '[]'
      ? JSON.stringify(draft.suggestedControls)
      : game.controls;

  db.prepare(`
    UPDATE games
    SET title = ?, description = ?, tags = ?, controls = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(nextTitle, draft.suggestedDescription, draft.suggestedTags, nextControls, game.id);

  // Also link newly matched high-traffic categories (e.g. Car Games, Bus Games) non-destructively
  if (Array.isArray(draft.matchedCategoryIds) && draft.matchedCategoryIds.length > 0) {
    const linkStmt = db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) VALUES (?, ?)');
    for (const cid of draft.matchedCategoryIds) {
      linkStmt.run(game.id, cid);
    }
    if (!game.category_id) {
      db.prepare('UPDATE games SET category_id = ? WHERE id = ?').run(draft.matchedCategoryIds[0], game.id);
    }
  }

  return draft;
};

export default async function gameRoutes(fastify, options) {
  // GET all games (supports ?status=, ?category=, ?q=, ?sort=)
  fastify.get('/games', async (request, reply) => {
    const { status, category, q, sort } = request.query || {};
    const adminAuth = isAdminRequest(request);
    if (status !== 'published' && !adminAuth) {
      return reply.code(401).send({
        success: false,
        message: 'Admin authentication required to view non-published games.',
      });
    }

    let query = GAME_SELECT;
    const whereClauses = [];
    const params = [];

    if (status && status !== 'all') {
      whereClauses.push('g.status = ?');
      params.push(status);
    }

    if (whereClauses.length > 0) {
      query += ' WHERE ' + whereClauses.join(' AND ');
    }

    if (sort === 'popular') {
      query += ' ORDER BY g.plays_count DESC, g.likes_count DESC, g.id DESC';
    } else if (sort === 'likes') {
      query += ' ORDER BY g.likes_count DESC, g.plays_count DESC, g.id DESC';
    } else {
      query += ' ORDER BY g.created_at DESC, g.id DESC';
    }

    let games = db.prepare(query).all(...params);

    if (q && q.trim()) {
      games = scoreAndFilterGamesByQuery(games, q);
    }

    if (category && category !== 'all') {
      const catTerm = category.toLowerCase().trim();
      games = games.filter((g) => {
        const slugs = (g.category_slugs || '').toLowerCase().split(',').map((s) => s.trim());
        const names = (g.category_names || '').toLowerCase().split(',').map((s) => s.trim());
        const tags = (g.tags || '').toLowerCase().split(',').map((s) => s.trim());
        return slugs.includes(catTerm) || names.includes(catTerm) || tags.includes(catTerm);
      });
    }

    if (!adminAuth) {
      games = games.map(({ source_provider, ...publicFields }) => publicFields);
    }

    return { success: true, games };
  });

  // GET single game by ID or slug
  fastify.get('/games/:identifier', async (request, reply) => {
    const { identifier } = request.params;
    const isNum = /^\d+$/.test(identifier);
    const adminAuth = isAdminRequest(request);
    const query = `
      ${GAME_SELECT}
      WHERE ${isNum ? 'g.id = ?' : 'g.slug = ?'}
    `;

    const game = db.prepare(query).get(identifier);
    if (!game || (game.status !== 'published' && !adminAuth)) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }
    if (!adminAuth) {
      const { source_provider, ...publicGame } = game;
      return { success: true, game: publicGame };
    }
    return { success: true, game };
  });

  // POST generate 150-200 word SEO title, description, tags & controls draft (without saving)
  fastify.post('/games/seo-suggest', { preHandler: requireAdmin }, async (request) => {
    const body = request.body || {};
    const draft = generateSeoGameDraft(body);
    return { success: true, ...draft };
  });

  // POST auto-upgrade SEO content for a single existing game
  fastify.post('/games/:id/seo-upgrade', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = request.params;
    const game = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(id);
    if (!game) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }

    const dbCategories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
    const draft = applySeoUpgradeToGame(game, dbCategories);

    const updated = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(game.id);
    return {
      success: true,
      wordCount: draft.wordCount,
      message: `Upgraded SEO copy (${draft.wordCount} words) for "${updated.title}".`,
      game: updated,
    };
  });

  // POST batch-upgrade SEO content across existing thin games (< 130 words, or overwrite=true)
  fastify.post('/games/seo-upgrade-all', { preHandler: requireAdmin }, async (request) => {
    const { overwrite = false } = request.body || {};
    const allGames = db.prepare(`${GAME_SELECT} ORDER BY g.id ASC`).all();
    const dbCategories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();

    let updatedCount = 0;
    let skippedCount = 0;

    for (const game of allGames) {
      const currentWords = countWords(game.description);
      if (!overwrite && currentWords >= 130) {
        skippedCount += 1;
        continue;
      }

      applySeoUpgradeToGame(game, dbCategories);
      updatedCount += 1;
    }

    return {
      success: true,
      updated: updatedCount,
      skipped: skippedCount,
      total: allGames.length,
      message: `SEO upgrade complete: ${updatedCount} games expanded to 150–210 words (${skippedCount} already rich skipped).`,
    };
  });

  // POST one-click AdSense policy & taxonomy cleanup across all existing games
  fastify.post('/games/adsense-cleanup', { preHandler: requireAdmin }, async (request) => {
    const { rewriteThinOnly = true, pauseTrademarkRisk = true } = request.body || {};
    const dbCategories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
    const busCat = dbCategories.find((c) => c.slug === 'bus-games');
    const allGames = db.prepare(`${GAME_SELECT} ORDER BY g.id ASC`).all();

    let fixedBusLinks = 0;
    let sanitizedRichGames = 0;
    let expandedThinGames = 0;
    let pausedTrademarkGames = 0;
    const trademarkPattern = /\b(gta|minecraft|fortnite|roblox|pokemon|mario|counter[- ]?strike|cs\s*online)\b/i;

    for (const game of allGames) {
      const busText = `${game.title} ${game.tags || ''}`;
      const isActualBus = /\b(bus|buses|coach|coaches|minibus|schoolbus|shuttle|transit)\b/i.test(busText);
      if (busCat && !isActualBus) {
        const delRes = db
          .prepare('DELETE FROM game_categories WHERE game_id = ? AND category_id = ?')
          .run(game.id, busCat.id);
        if (delRes.changes > 0) fixedBusLinks += 1;
        if (game.category_id === busCat.id) {
          const cleanGameForMatch = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(game.id) || game;
          const fallbackCat = assignBestCategoriesToGame(
            cleanGameForMatch,
            dbCategories.filter((c) => c.id !== busCat.id)
          );
          if (fallbackCat.matchedIds[0]) {
            db.prepare('UPDATE games SET category_id = ? WHERE id = ?').run(fallbackCat.matchedIds[0], game.id);
          }
        }
      }

      const words = countWords(game.description);
      if (words >= 130 && rewriteThinOnly) {
        // Preserve unique 130-800+ word copy while stripping leaked third-party brands / double "Developed by"
        if (hasSourceLeakOrBoilerplate(game.description) || /\b(?:FreezeNova|Poki|OnlineGames\.io|GameMonetize)\b/i.test(game.developer || '')) {
          const cleanedDesc = cleanSourceProse(game.description, game.title);
          const cleanedDev = /\b(?:FreezeNova|Poki|OnlineGames\.io|GameMonetize)\b/i.test(game.developer || '')
            ? ''
            : game.developer;
          db.prepare('UPDATE games SET description = ?, developer = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
            .run(cleanedDesc, cleanedDev || '', game.id);
          sanitizedRichGames += 1;
        }
      } else {
        const refreshed = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(game.id);
        applySeoUpgradeToGame(refreshed || game, dbCategories, { rewriteOriginal: true });
        expandedThinGames += 1;
      }

      if (pauseTrademarkRisk && game.status === 'published' && trademarkPattern.test(`${game.title} ${game.slug}`)) {
        db.prepare("UPDATE games SET status = 'testing', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(game.id);
        pausedTrademarkGames += 1;
      }
    }

    // Merge duplicate / policy-risk categories safely if redundant
    const shooterCat = dbCategories.find((c) => c.slug === 'shooter');
    const shootingCat = dbCategories.find((c) => c.slug === 'shooting');
    if (shooterCat && shootingCat) {
      db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) SELECT game_id, ? FROM game_categories WHERE category_id = ?').run(shooterCat.id, shootingCat.id);
      db.prepare('DELETE FROM categories WHERE id = ?').run(shootingCat.id);
    }
    const carCat = dbCategories.find((c) => c.slug === 'car-games');
    const drivingCat = dbCategories.find((c) => c.slug === 'driving');
    if (carCat && drivingCat) {
      db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) SELECT game_id, ? FROM game_categories WHERE category_id = ?').run(carCat.id, drivingCat.id);
      db.prepare('DELETE FROM categories WHERE id = ?').run(drivingCat.id);
    }
    for (const riskySlug of ['gta-game', 'minecraft']) {
      const rc = dbCategories.find((c) => c.slug === riskySlug);
      if (rc) {
        db.prepare('DELETE FROM game_categories WHERE category_id = ?').run(rc.id);
        db.prepare('DELETE FROM categories WHERE id = ?').run(rc.id);
      }
    }

    return {
      success: true,
      fixedBusLinks,
      sanitizedRichGames,
      expandedThinGames,
      pausedTrademarkGames,
      message: `AdSense cleanup done: removed ${fixedBusLinks} mistaken Bus Games links, sanitized ${sanitizedRichGames} rich descriptions (preserving unique words), expanded ${expandedThinGames} thin games, merged duplicate categories, and paused ${pausedTrademarkGames} trademark-risk title(s) to Testing.`,
    };
  });

  // POST upload game ZIP and full metadata
  fastify.post('/games/upload', { preHandler: requireAdmin }, async (request, reply) => {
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

    const cleanSourceType = ['zip', 'itch', 'httrack', 'github', 'embed'].includes(source_type)
      ? source_type
      : 'zip';
    const defaultProviderMap = {
      itch: 'Itch.io',
      httrack: 'WinHTTrack',
      github: 'GitHub',
      embed: 'External Embed URL',
      zip: 'Direct ZIP Upload',
    };
    const cleanSourceProvider = (fields.source_provider || '').trim() || defaultProviderMap[cleanSourceType] || 'Direct ZIP Upload';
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

    let categoryIds = parseCategoryIds(fields.category_ids);
    if (categoryIds.length === 0) {
      const suggested = matchCategoriesForGame({ title, description, tags });
      categoryIds = suggested.matchedIds;
    }

    // Auto-generate 150-200 word SEO description & tags when uploading without manual text
    let finalDescription = (description || '').trim();
    let finalTags = (tags || '').trim();
    let finalControls = controls;
    if (!finalDescription) {
      const seoDraft = generateSeoGameDraft({
        title,
        description: '',
        tags: finalTags,
        categoryIds,
        developer,
        game_engine,
        platforms,
        controls,
      });
      finalDescription = seoDraft.suggestedDescription;
      if (!finalTags) finalTags = seoDraft.suggestedTags;
      if (!finalControls || finalControls === '[]') finalControls = seoDraft.suggestedControls;
    }
    const slug = toCleanSlug(fields.slug || title);

    if (!slug) {
      return reply.code(400).send({ success: false, message: 'Invalid game title/slug.' });
    }

    const existing = db.prepare('SELECT id, title FROM games WHERE slug = ? OR LOWER(TRIM(title)) = LOWER(TRIM(?))').get(slug, title);
    if (existing) {
      return reply.code(400).send({
        success: false,
        message: `A game named "${existing.title}" (or slug "${slug}") already exists. Duplicates are blocked.`
      });
    }

    if (cleanSourceType === 'embed' && cleanSourceUrl) {
      const cleanCheck = cleanSourceUrl.replace(/\/+$/, '');
      const dupUrl = db.prepare('SELECT id, title FROM games WHERE LOWER(TRIM(source_url)) = LOWER(?) OR LOWER(TRIM(game_path)) = LOWER(?)').get(cleanCheck, cleanCheck);
      if (dupUrl) {
        return reply.code(400).send({
          success: false,
          message: `This embed URL is already used by "${dupUrl.title}".`
        });
      }
    }

    try {
      // 1. Extract, auto-heal, prune bloat, and run early static audit
      let gamePath = cleanSourceUrl;
      let findings = [];
      let sizeKb = 0;
      if (cleanSourceType !== 'embed') {
        const processed = await processGameZip(zipBuffer, slug);
        gamePath = processed.gamePath;
        findings = processed.findings || [];
        sizeKb = processed.sizeKb || 0;
      }

      // 2. Insert into games table with status 'testing'
      const stmt = db.prepare(`
        INSERT INTO games (
          title, slug, description, developer, release_date, game_engine,
          platforms, orientation, tags, controls, source_type, source_provider, source_url,
          category_id, thumbnail, game_path, status, plays_count, likes_count, size_kb, is_featured
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'testing', ?, ?, ?, ?)
      `);

      const firstCatId = categoryIds.length > 0 ? categoryIds[0] : null;
      const initialPlays = Math.max(0, Number(plays_count || 0) || 0);
      const explicitLikes = Math.max(0, Number(likes_count || 0) || 0);
      const initialLikes = explicitLikes > 0 ? explicitLikes : getStarterLikesForGame(title.trim(), slug);

      const result = stmt.run(
        title.trim(),
        slug,
        finalDescription,
        developer || '',
        release_date || '',
        game_engine || 'HTML5 / Canvas',
        platforms || 'Browser (Desktop, Mobile, Tablet)',
        orientation || 'Landscape',
        finalTags,
        normalizeControlsJson(finalControls),
        cleanSourceType,
        cleanSourceProvider,
        cleanSourceUrl,
        firstCatId,
        thumbnailName ? `/uploads/${thumbnailName}` : '',
        gamePath,
        initialPlays,
        initialLikes,
        sizeKb,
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

      // 4. Record early audit & auto-healer findings into game_issues
      for (const f of findings) {
        recordGameIssue({
          gameId: newGameId,
          slug,
          ...f,
        });
      }

      // 5. Run automated verification pipeline before manual testing
      const verification = await runAutomatedVerification(newGameId);
      const healthStatus = recalculateGameHealth(newGameId);

      return {
        success: true,
        message: `Game uploaded & auto-verified (${verification.verification_status}). Ready for manual testing!`,
        game: {
          id: newGameId,
          title: title.trim(),
          slug,
          gamePath,
          categoryIds,
          status: 'testing',
          health_status: healthStatus,
          verification_status: verification.verification_status,
          size_kb: verification.size_kb,
          findings_count: findings.length,
        },
        verification,
      };
    } catch (err) {
      return reply.code(400).send({ success: false, message: err.message });
    }
  });

  // PUT update existing game details & metadata (supports multipart with optional new thumbnail or JSON)
  fastify.put('/games/:id', { preHandler: requireAdmin }, async (request, reply) => {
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
    const updateProviderDefaults = {
      itch: 'Itch.io',
      httrack: 'WinHTTrack',
      github: 'GitHub',
      embed: 'External Embed URL',
      zip: 'Direct ZIP Upload',
    };
    const nextSourceProvider =
      fields.source_provider !== undefined && String(fields.source_provider).trim()
        ? String(fields.source_provider).trim()
        : ((existing.source_provider && nextSourceType === existing.source_type)
            ? existing.source_provider
            : (updateProviderDefaults[nextSourceType] || existing.source_provider || 'Direct ZIP Upload'));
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
        source_provider = ?,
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
      nextSourceProvider,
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

    const updated = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(id);
    return { success: true, message: 'Game details updated successfully.', game: updated };
  });

  // POST 1-Click Re-Scan, Entry Fix & Auto-Heal on an existing game
  fastify.post('/games/:id/heal', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = request.params;
    const game = db.prepare('SELECT * FROM games WHERE id = ?').get(id);
    if (!game) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }

    if (game.source_type === 'embed') {
      const verification = await runAutomatedVerification(game.id);
      const updated = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(game.id);
      return {
        success: true,
        message: `Embed game verified (${verification.verification_status}).`,
        game: updated,
        findings: [],
        verification,
      };
    }

    const { gamePath, findings, sizeKb } = healAndAuditExistingGame(game.slug);

    clearAuditIssuesForGame(game.id);
    if (gamePath && gamePath !== game.game_path) {
      db.prepare('UPDATE games SET game_path = ?, size_kb = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(gamePath, sizeKb || 0, game.id);
    }

    for (const f of findings) {
      recordGameIssue({
        gameId: game.id,
        slug: game.slug,
        ...f,
      });
    }

    const verification = await runAutomatedVerification(game.id);
    const healthStatus = recalculateGameHealth(game.id);
    const updated = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(game.id);

    return {
      success: true,
      message: gamePath
        ? `Scan, Auto-Heal & Verify completed (${verification.verification_status}). Health: ${healthStatus}`
        : 'Scan completed — directory missing on disk.',
      game: updated,
      findings,
      verification,
    };
  });

  // POST run Automated Pre-Test Verification Pipeline on a game
  fastify.post('/games/:id/verify', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = request.params;
    try {
      const verification = await runAutomatedVerification(id);
      const updated = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(id);
      return {
        success: true,
        message: `Automated verification status: ${verification.verification_status}`,
        ...verification,
        game: updated,
      };
    } catch (err) {
      return reply.code(404).send({ success: false, message: err.message });
    }
  });

  // PATCH update game status (draft -> testing -> published -> archived)
  fastify.patch('/games/:id/status', { preHandler: requireAdmin }, async (request, reply) => {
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

  const deleteGameAssetsAndRow = (game) => {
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

    db.prepare('DELETE FROM game_categories WHERE game_id = ?').run(game.id);
    db.prepare('DELETE FROM games WHERE id = ?').run(game.id);
  };

  // POST bulk operations on selected game IDs (publish, testing, draft, seo_upgrade, heal_verify, add_category, delete)
  fastify.post('/games/bulk', { preHandler: requireAdmin }, async (request, reply) => {
    const { ids = [], action = '', category_id = null } = request.body || {};
    const cleanIds = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter(Boolean))];
    if (cleanIds.length === 0) {
      return reply.code(400).send({ success: false, message: 'Select at least one game first.' });
    }

    const dbCategories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
    let processed = 0;

    if (['publish', 'testing', 'draft'].includes(action)) {
      const nextStatus = action === 'publish' ? 'published' : action;
      const stmt = db.prepare('UPDATE games SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
      for (const gid of cleanIds) {
        const res = stmt.run(nextStatus, gid);
        if (res.changes > 0) processed += 1;
      }
      return {
        success: true,
        processed,
        message: `Updated ${processed} game(s) to "${nextStatus}".`,
      };
    }

    if (action === 'seo_upgrade') {
      for (const gid of cleanIds) {
        const game = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(gid);
        if (!game) continue;
        applySeoUpgradeToGame(game, dbCategories);
        processed += 1;
      }
      return {
        success: true,
        processed,
        message: `Upgraded SEO title, 150–210w description & tags for ${processed} game(s).`,
      };
    }

    if (action === 'auto_categorize') {
      for (const gid of cleanIds) {
        const game = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(gid);
        if (!game) continue;
        assignBestCategoriesToGame(game, dbCategories);
        processed += 1;
      }
      return {
        success: true,
        processed,
        message: `Auto-matched best categories for ${processed} game(s).`,
      };
    }

    if (action === 'add_likes') {
      const likesDelta = Math.max(1, Math.min(5000, Number(request.body?.likes_count || 25) || 25));
      const stmt = db.prepare(
        'UPDATE games SET likes_count = COALESCE(likes_count, 0) + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
      );
      for (const gid of cleanIds) {
        const res = stmt.run(likesDelta, gid);
        if (res.changes > 0) processed += 1;
      }
      return {
        success: true,
        processed,
        message: `Added +${likesDelta} likes to ${processed} selected game(s).`,
      };
    }

    if (action === 'complete_improve') {
      const likesStmt = db.prepare('UPDATE games SET likes_count = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
      for (const gid of cleanIds) {
        const game = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(gid);
        if (!game) continue;

        assignBestCategoriesToGame(game, dbCategories);
        const refreshed = db.prepare(`${GAME_SELECT} WHERE g.id = ?`).get(gid);
        applySeoUpgradeToGame(refreshed || game, dbCategories);

        if (Number(game.likes_count || 0) <= 0) {
          likesStmt.run(getStarterLikesForGame(game.title, game.slug), game.id);
        }

        if (game.source_type !== 'embed') {
          healAndAuditExistingGame(game.slug);
        }
        await runAutomatedVerification(game.id);
        recalculateGameHealth(game.id);
        processed += 1;
      }
      return {
        success: true,
        processed,
        message: `Completed full improvement (best categories, 150–210w SEO, starter likes, heal & verify) for ${processed} game(s).`,
      };
    }

    if (action === 'heal_verify') {
      for (const gid of cleanIds) {
        const game = db.prepare('SELECT * FROM games WHERE id = ?').get(gid);
        if (!game) continue;
        if (game.source_type !== 'embed') {
          healAndAuditExistingGame(game.slug);
        }
        await runAutomatedVerification(game.id);
        recalculateGameHealth(game.id);
        processed += 1;
      }
      return {
        success: true,
        processed,
        message: `Scanned, healed & verified ${processed} selected game(s).`,
      };
    }

    if (action === 'add_category') {
      const catId = Number(category_id);
      const cat = catId ? db.prepare('SELECT id, name FROM categories WHERE id = ?').get(catId) : null;
      if (!cat) {
        return reply.code(400).send({ success: false, message: 'Please choose a valid category.' });
      }
      const insertCat = db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) VALUES (?, ?)');
      for (const gid of cleanIds) {
        const g = db.prepare('SELECT id, category_id FROM games WHERE id = ?').get(gid);
        if (!g) continue;
        insertCat.run(gid, cat.id);
        if (!g.category_id) {
          db.prepare('UPDATE games SET category_id = ? WHERE id = ?').run(cat.id, gid);
        }
        processed += 1;
      }
      return {
        success: true,
        processed,
        message: `Added category "${cat.name}" to ${processed} game(s).`,
      };
    }

    if (action === 'delete') {
      for (const gid of cleanIds) {
        const game = db.prepare('SELECT * FROM games WHERE id = ?').get(gid);
        if (!game) continue;
        deleteGameAssetsAndRow(game);
        processed += 1;
      }
      return {
        success: true,
        processed,
        message: `Permanently deleted ${processed} selected game(s) and their disk files.`,
      };
    }

    return reply.code(400).send({ success: false, message: 'Unsupported bulk action.' });
  });

  // DELETE a game (removes from database AND deletes game folder + thumbnail on disk)
  fastify.delete('/games/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const { id } = request.params;
    const game = db.prepare('SELECT * FROM games WHERE id = ?').get(id);

    if (!game) {
      return reply.code(404).send({ success: false, message: 'Game not found.' });
    }

    deleteGameAssetsAndRow(game);
    return { success: true, message: `Game "${game.title}" and its files were deleted completely.` };
  });
}
