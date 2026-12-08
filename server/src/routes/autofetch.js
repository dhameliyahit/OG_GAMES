import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from '../db/database.js';
import { processGameZip } from '../services/zipService.js';
import { recordGameIssue } from '../services/issueService.js';
import { runAutomatedVerification } from '../services/verifyService.js';
import { matchCategoriesForGame, expandCategorySearchTerms } from '../services/categoryMatcher.js';
import { generateSeoGameDraft, countWords, getStarterLikesForGame } from '../services/seoContentService.js';
import {
  fetchOnlineGamesCategories,
  syncOnlineGamesCategories,
  enrichOnlineGamesItem,
} from '../services/onlineGamesService.js';
import { requireAdmin } from '../utils/authToken.js';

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

const stripHtmlTags = (s) =>
  String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normalizeFeedItem = (raw, dbCategories) => {
  const title = (raw.title || raw.name || '').trim();
  const embedUrl = (raw.url || raw.game_url || raw.embed || raw.game_path || raw.homepage || '').trim();
  const zipUrl = (raw.zip_url || '').trim();
  if (!title || (!/^https?:\/\//i.test(embedUrl) && !/^https?:\/\//i.test(zipUrl))) return null;

  const slug = toCleanSlug(title);
  const orientation = Number(raw.height) > Number(raw.width) ? 'Portrait' : 'Landscape';
  const description = stripHtmlTags(raw.description || '').replace(/^About\s+/i, '').trim();
  const instructions = stripHtmlTags(raw.instructions || '').trim();
  const rawCategory = (raw.category || '').trim();
  const tags = Array.isArray(raw.tags)
    ? raw.tags.join(', ')
    : Array.isArray(raw.topics)
      ? raw.topics.join(', ')
      : String(raw.tags || '');

  const matched = matchCategoriesForGame(
    { title, description, tags, category: rawCategory },
    dbCategories
  );

  return {
    title,
    slug,
    page_slug: raw.page_slug || slug,
    description,
    instructions,
    category: rawCategory || matched.matchedNames[0] || 'Arcade',
    matched_category_ids: matched.matchedIds,
    matched_category_names: matched.matchedNames,
    tags,
    thumb: (raw.thumb || raw.thumbnail || raw.image || '').trim(),
    url: embedUrl,
    zip_url: zipUrl,
    preferred_mode: /^https?:\/\//i.test(embedUrl) ? 'embed' : 'zip_url',
    source_provider: raw._source_provider || '',
    orientation,
    developer: (raw.author || raw.developer || (raw.owner && raw.owner.login) || 'HTML5 Studio').trim(),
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

const downloadThumbnail = async (thumbUrl) => {
  if (!thumbUrl || !/^https?:\/\//i.test(thumbUrl)) return '';
  try {
    const thumbRes = await fetch(thumbUrl, { signal: AbortSignal.timeout(5000) });
    if (thumbRes.ok) {
      const buf = Buffer.from(await thumbRes.arrayBuffer());
      if (buf.length > 0 && buf.length < 3 * 1024 * 1024) {
        const ext = path.extname(new URL(thumbUrl).pathname) || '.jpg';
        const safeExt = /\.(png|jpg|jpeg|webp|gif)$/i.test(ext) ? ext : '.jpg';
        const fileName = `thumb_${Date.now()}_${Math.floor(Math.random() * 1000)}${safeExt}`;
        fs.writeFileSync(path.join(uploadsDir, fileName), buf);
        return `/uploads/${fileName}`;
      }
    }
  } catch {
    return thumbUrl;
  }
  return thumbUrl;
};

const extractMetaTag = (html, nameOrProp) => {
  const regex = new RegExp(
    `<meta[^>]+(?:name|property)=["']${nameOrProp}["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${nameOrProp}["']`,
    'i'
  );
  const m = html.match(regex);
  return m ? (m[1] || m[2] || '').trim() : '';
};

export default async function autofetchRoutes(fastify, options) {
  fastify.addHook('preHandler', requireAdmin);

  // 0. Sync primary OnlineGames.io categories cleanly into local SQLite
  fastify.post('/autofetch/sync-onlinegames-categories', async () => {
    const remoteCats = await fetchOnlineGamesCategories();
    const synced = syncOnlineGamesCategories(db, remoteCats);
    return {
      success: true,
      message: synced.created.length > 0
        ? `Added ${synced.created.length} new OnlineGames.io categories (${synced.total} total categories).`
        : `All ${remoteCats.length} OnlineGames.io categories are already synced (${synced.total} total).`,
      created: synced.created,
      total: synced.total,
      categories: synced.categories,
    };
  });

  // 1. Multi-source Auto-Fetch Catalog Preview (GameMonetize, OnlineGames.io, GitHub JS13k, Custom JSON)
  fastify.post('/autofetch/preview', async (request, reply) => {
    const {
      provider = 'onlinegames',
      category = 'all',
      count = 20,
      feedUrl = '',
      search = '',
    } = request.body || {};
    const limit = Math.min(Math.max(Number(count) || 20, 1), 300);

    try {
      const dbCategories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
      const selectedCatObj = category && category !== 'all'
        ? dbCategories.find((c) => c.slug.toLowerCase() === category.toLowerCase() || c.name.toLowerCase() === category.toLowerCase())
        : null;
      const expandedTerms = selectedCatObj ? expandCategorySearchTerms(selectedCatObj) : (category !== 'all' ? [category.toLowerCase()] : []);

      let rawList = [];
      let providerLabel = '';

      if (provider === 'gamemonetize') {
        providerLabel = 'GameMonetize';
        const fetchNum = category && category !== 'all' ? Math.min(Math.max(limit * 4, 80), 100) : limit;
        const params = new URLSearchParams({ format: '0', num: String(fetchNum) });
        const res = await fetch(`https://gamemonetize.com/feed.php?${params.toString()}`, {
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) throw new Error(`GameMonetize returned HTTP ${res.status}`);
        const data = await res.json();
        rawList = (Array.isArray(data) ? data : (data.games || [])).map((x) => ({ ...x, _source_provider: providerLabel }));
      } else if (provider === 'onlinegames') {
        providerLabel = 'OnlineGames.io';
        const res = await fetch('https://www.onlinegames.io/media/plugins/genGames/embed.json', {
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) throw new Error(`OnlineGames.io returned HTTP ${res.status}`);
        const data = await res.json();
        rawList = (Array.isArray(data) ? data : (data.games || [])).map((x) => ({ ...x, _source_provider: providerLabel }));
      } else if (provider === 'github_js13k') {
        providerLabel = 'GitHub JS13k';
        const searchTerm = expandedTerms.find((t) => t.length >= 3 && t !== 'game' && t !== 'games') || '';
        const topicQ = searchTerm && !selectedCatObj?.slug?.includes('-')
          ? `topic:js13k+${encodeURIComponent(searchTerm)}+in:name,description,topics`
          : 'topic:js13k+game';
        const res = await fetch(
          `https://api.github.com/search/repositories?q=${topicQ}&sort=stars&order=desc&per_page=${Math.min(limit, 30)}`,
          {
            headers: { 'User-Agent': 'OGGames-Importer/1.0', Accept: 'application/vnd.github+json' },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (!res.ok) throw new Error(`GitHub API returned HTTP ${res.status}`);
        const data = await res.json();
        rawList = (data.items || []).map((repo) => ({
          title: repo.name.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          description: repo.description || 'Lightweight JS13k open-source HTML5 indie game.',
          url: repo.homepage && /^https?:\/\//i.test(repo.homepage) ? repo.homepage : '',
          zip_url: `https://github.com/${repo.full_name}/archive/refs/heads/${repo.default_branch || 'main'}.zip`,
          tags: repo.topics || ['js13k', 'indie', 'html5'],
          thumb: repo.owner?.avatar_url || '',
          developer: repo.owner?.login || 'Indie Developer',
          category: selectedCatObj?.name || 'Arcade',
          _source_provider: providerLabel,
        }));
      } else if (provider === 'custom_json') {
        providerLabel = 'Custom JSON Feed';
        if (!/^https?:\/\//i.test(feedUrl)) {
          return reply.code(400).send({ success: false, message: 'Provide a valid http(s) JSON feed URL.' });
        }
        const res = await fetch(feedUrl.trim(), { signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw new Error(`Custom feed returned HTTP ${res.status}`);
        const data = await res.json();
        rawList = (Array.isArray(data) ? data : (data.games || data.items || [])).map((x) => ({ ...x, _source_provider: providerLabel }));
      } else {
        return reply.code(400).send({ success: false, message: 'Unsupported feed provider.' });
      }

      const existingRows = db.prepare('SELECT slug, title, source_url, game_path FROM games').all();
      const existingSlugs = new Set(existingRows.map((g) => g.slug.toLowerCase()));
      const existingTitles = new Set(existingRows.map((g) => g.title.trim().toLowerCase()));
      const existingUrls = new Set(
        existingRows
          .flatMap((g) => [g.source_url, g.game_path])
          .filter((u) => /^https?:\/\//i.test(String(u || '')))
          .map((u) => String(u).trim().toLowerCase().replace(/\/+$/, ''))
      );

      let items = rawList
        .map((r) => normalizeFeedItem(r, dbCategories))
        .filter(Boolean)
        .map((item) => {
          const normTitle = item.title.trim().toLowerCase();
          const normUrl = (item.url || '').trim().toLowerCase().replace(/\/+$/, '');
          const normZip = (item.zip_url || '').trim().toLowerCase().replace(/\/+$/, '');
          const isDup =
            existingSlugs.has(item.slug.toLowerCase()) ||
            existingTitles.has(normTitle) ||
            (normUrl && existingUrls.has(normUrl)) ||
            (normZip && existingUrls.has(normZip));
          return {
            ...item,
            already_imported: isDup,
          };
        });

      if (category && category !== 'all') {
        items = items.filter((item) => {
          const hay = `${item.title} ${item.category} ${item.tags} ${item.description}`.toLowerCase();
          const idMatched = selectedCatObj && item.matched_category_ids.includes(selectedCatObj.id);
          const termMatched = expandedTerms.some((t) => hay.includes(t));
          return idMatched || termMatched;
        });

        // Ensure requested custom category is attached cleanly in preview pills if matched by expanded terms
        if (selectedCatObj) {
          items = items.map((item) =>
            item.matched_category_ids.includes(selectedCatObj.id)
              ? item
              : {
                  ...item,
                  matched_category_ids: [selectedCatObj.id, ...item.matched_category_ids],
                  matched_category_names: [selectedCatObj.name, ...item.matched_category_names],
                }
          );
        }
      }

      if (search && search.trim()) {
        const sLower = search.trim().toLowerCase();
        items = items.filter(
          (item) =>
            item.title.toLowerCase().includes(sLower) ||
            item.tags.toLowerCase().includes(sLower) ||
            item.description.toLowerCase().includes(sLower)
        );
      }

      return { success: true, items: items.slice(0, limit), total: items.length };
    } catch (err) {
      return reply.code(502).send({
        success: false,
        message: `Failed to fetch catalog: ${err.message}`,
      });
    }
  });

  // 2. Smart URL Metadata Extractor (Manual/Semi-Auto import from ANY game page or URL)
  fastify.post('/autofetch/extract-url', async (request, reply) => {
    const { url } = request.body || {};
    if (!url || !/^https?:\/\//i.test(url.trim())) {
      return reply.code(400).send({ success: false, message: 'Please provide a valid http(s) game URL.' });
    }

    const cleanUrl = url.trim();
    try {
      const res = await fetch(cleanUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 OGGames-Metadata-Bot/1.0' },
        redirect: 'follow',
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) {
        return reply.code(400).send({ success: false, message: `URL returned HTTP ${res.status}` });
      }

      const xfo = (res.headers.get('x-frame-options') || '').toUpperCase();
      const csp = (res.headers.get('content-security-policy') || '').toLowerCase();
      const iframeBlocked =
        xfo === 'DENY' ||
        xfo === 'SAMEORIGIN' ||
        csp.includes("frame-ancestors 'none'");

      const html = await res.text();
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const rawTitle =
        extractMetaTag(html, 'og:title') ||
        extractMetaTag(html, 'twitter:title') ||
        (titleMatch ? titleMatch[1].trim() : '');

      const title = rawTitle
        .replace(/\s*[-|–]\s*itch\.io.*$/i, '')
        .replace(/\s*by\s+[^-|]+$/i, '')
        .trim();

      const description =
        extractMetaTag(html, 'og:description') ||
        extractMetaTag(html, 'description') ||
        '';
      const thumb =
        extractMetaTag(html, 'og:image') ||
        extractMetaTag(html, 'twitter:image') ||
        '';
      const tags = extractMetaTag(html, 'keywords') || '';
      const developer = extractMetaTag(html, 'author') || '';

      // Detect embed iframe inside page if user pasted a wrapper game page
      const iframeSrcMatch = html.match(/<iframe[^>]+src=["']([^"']+)["']/i);
      let resolvedUrl = res.url || cleanUrl;
      if (iframeSrcMatch && iframeSrcMatch[1] && /^https?:\/\//i.test(iframeSrcMatch[1])) {
        resolvedUrl = iframeSrcMatch[1];
      }

      const dbCategories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
      const matched = matchCategoriesForGame({ title, description, tags }, dbCategories);

      let extractedProvider = 'Extracted URL';
      try {
        extractedProvider = new URL(cleanUrl).hostname.replace(/^www\./, '');
      } catch {
        // fallback to Extracted URL
      }

      const adWrapperDetected =
        /universal\.wgplayer\.com|pagead2\.googlesyndication\.com|doubleclick\.net|gamemonetize\.com\/sdk/i.test(html);

      return {
        success: true,
        extracted: {
          title: title || 'Untitled Browser Game',
          description: stripHtmlTags(description),
          thumb,
          url: resolvedUrl,
          tags,
          developer,
          source_provider: extractedProvider,
          iframe_blocked: iframeBlocked,
          ad_wrapper_detected: adWrapperDetected,
          matched_category_ids: matched.matchedIds,
          matched_category_names: matched.matchedNames,
        },
      };
    } catch (err) {
      return reply.code(400).send({ success: false, message: `Could not inspect URL: ${err.message}` });
    }
  });

  // 3. Auto-Import with Multi-Category Matching + Auto-Verify
  fastify.post('/autofetch/import', async (request, reply) => {
    const body = request.body || {};
    const mode = body.mode || 'embed'; // 'embed' | 'zip_url'
    const title = (body.title || '').trim();

    if (!title) {
      return reply.code(400).send({ success: false, message: 'Game title is required.' });
    }

    const baseSlug = toCleanSlug(body.slug || title);
    const normCheckUrl = String(body.url || body.zipUrl || body.zip_url || '').trim().replace(/\/+$/, '');
    const dupRow = db
      .prepare(
        `SELECT id, title FROM games
         WHERE LOWER(slug) = LOWER(?)
            OR LOWER(TRIM(title)) = LOWER(TRIM(?))
            OR (? != '' AND (LOWER(TRIM(source_url)) = LOWER(?) OR LOWER(TRIM(game_path)) = LOWER(?)))
         LIMIT 1`
      )
      .get(baseSlug, title, normCheckUrl, normCheckUrl, normCheckUrl);

    if (dupRow && !body.allow_duplicate) {
      return reply.code(409).send({
        success: false,
        duplicate: true,
        message: `Skipped duplicate: "${dupRow.title}" is already in your catalog (ID #${dupRow.id}).`,
      });
    }

    const slug = ensureUniqueSlug(baseSlug);

    try {
      let gamePath = '';
      let sizeKb = 0;
      let findings = [];
      let sourceType = 'embed';
      let sourceUrl = (body.url || '').trim();

      if (mode === 'zip_url') {
        const zipUrl = (body.zipUrl || body.zip_url || '').trim();
        if (!/^https?:\/\//i.test(zipUrl)) {
          return reply.code(400).send({ success: false, message: 'Valid http(s) ZIP URL is required.' });
        }

        const zipRes = await fetch(zipUrl, {
          headers: { 'User-Agent': 'OGGames-Importer/1.0' },
          signal: AbortSignal.timeout(30000),
        });
        if (!zipRes.ok) {
          return reply.code(400).send({ success: false, message: `Failed to download ZIP (HTTP ${zipRes.status})` });
        }
        const zipBuffer = Buffer.from(await zipRes.arrayBuffer());

        sourceType = zipUrl.includes('itch') ? 'itch' : zipUrl.includes('github') ? 'github' : 'zip';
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

      const sourceProvider =
        (body.source_provider || '').trim() ||
        (mode === 'zip_url'
          ? (sourceUrl.includes('github') ? 'GitHub JS13k' : sourceUrl.includes('itch') ? 'Itch.io' : 'Remote ZIP')
          : (sourceUrl.includes('gamemonetize')
              ? 'GameMonetize'
              : sourceUrl.includes('onlinegames') || sourceUrl.includes('wgplayground')
                ? 'OnlineGames.io'
                : 'External URL'));

      let enriched = null;
      if (sourceProvider === 'OnlineGames.io' && body.enrich !== false) {
        enriched = await enrichOnlineGamesItem(db, {
          ...body,
          slug,
          category_ids: [],
        }, {
          autoCreateCategories: body.auto_create_categories !== false,
        });
      }

      const finalThumbUrl = enriched?.thumb || body.thumb;
      const thumbnailPath = await downloadThumbnail(finalThumbUrl);

      // Resolve ALL matching categories cleanly (merge user selections + enriched site categories)
      let categoryIdSet = new Set();
      if (Array.isArray(body.category_ids) && body.category_ids.length > 0) {
        body.category_ids.map(Number).filter(Boolean).forEach((id) => categoryIdSet.add(id));
      } else if (typeof body.category_ids === 'string' && body.category_ids.trim()) {
        body.category_ids.split(',').map((id) => Number(id.trim())).filter(Boolean).forEach((id) => categoryIdSet.add(id));
      } else if (body.category_id) {
        categoryIdSet.add(Number(body.category_id));
      }

      if (enriched?.category_ids?.length) {
        enriched.category_ids.forEach((id) => categoryIdSet.add(Number(id)));
      }

      if (categoryIdSet.size === 0) {
        const matched = matchCategoriesForGame({
          title,
          description: enriched?.description || body.description || '',
          tags: enriched?.tags || body.tags || '',
          category: body.category || '',
        });
        matched.matchedIds.forEach((id) => categoryIdSet.add(id));
      }

      const categoryIds = [...categoryIdSet].filter(Boolean);
      const primaryCategoryId = categoryIds.length > 0 ? categoryIds[0] : null;
      const controls = enriched?.controls?.length > 0
        ? JSON.stringify(enriched.controls)
        : body.controls
          ? (typeof body.controls === 'string' ? body.controls : JSON.stringify(body.controls))
          : body.instructions
            ? JSON.stringify([{ keys: 'Controls', action: String(body.instructions).slice(0, 140) }])
            : '[]';

      let finalDescription = enriched?.description || body.description || '';
      const finalDeveloper = (enriched?.developer && enriched.developer !== 'Online Studio')
        ? enriched.developer
        : (body.developer && body.developer !== 'HTML5 Studio' ? body.developer : enriched?.developer || 'HTML5 Studio');
      const finalReleaseDate = enriched?.release_date || new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const finalEngine = enriched?.game_engine || (mode === 'zip_url' ? 'HTML5 / ZIP' : 'HTML5 / WebGL');
      const finalPlatforms = enriched?.platforms || 'Browser (Desktop, Mobile, Tablet)';
      let finalTags = enriched?.tags || body.tags || '';
      let finalControls = controls;
      let cleanTitle = title;

      if (body.auto_seo !== false && countWords(finalDescription) < 145) {
        const seoDraft = generateSeoGameDraft({
          title,
          description: finalDescription,
          tags: finalTags,
          categoryIds,
          developer: finalDeveloper,
          game_engine: finalEngine,
          platforms: finalPlatforms,
          controls: finalControls,
        });
        cleanTitle = seoDraft.suggestedTitle || title;
        finalDescription = seoDraft.suggestedDescription;
        if (!finalTags || finalTags.split(',').length < 5) {
          finalTags = seoDraft.suggestedTags;
        }
        if ((!finalControls || finalControls === '[]') && seoDraft.suggestedControls?.length) {
          finalControls = JSON.stringify(seoDraft.suggestedControls);
        }
      }

      const starterLikes = Math.max(0, Number(body.likes_count || 0) || 0) || getStarterLikesForGame(cleanTitle, slug);

      const result = db.prepare(`
        INSERT INTO games (
          title, slug, description, developer, release_date, game_engine,
          platforms, orientation, tags, controls, source_type, source_provider, source_url,
          category_id, thumbnail, game_path, status, likes_count, size_kb
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'testing', ?, ?)
      `).run(
        cleanTitle,
        slug,
        finalDescription,
        finalDeveloper,
        finalReleaseDate,
        finalEngine,
        finalPlatforms,
        body.orientation || 'Landscape',
        finalTags,
        finalControls,
        sourceType,
        sourceProvider,
        sourceUrl,
        primaryCategoryId,
        thumbnailPath,
        gamePath,
        starterLikes,
        sizeKb
      );

      const newGameId = Number(result.lastInsertRowid);
      if (categoryIds.length > 0) {
        const insertGameCat = db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) VALUES (?, ?)');
        for (const catId of categoryIds) {
          insertGameCat.run(newGameId, catId);
        }
      }

      for (const f of findings) {
        recordGameIssue({ gameId: newGameId, slug, ...f });
      }

      const verification = await runAutomatedVerification(newGameId);
      const createdGame = db.prepare(`
        SELECT g.*,
          COALESCE((
            SELECT GROUP_CONCAT(name, ', ')
            FROM (SELECT c.name FROM game_categories gc2 JOIN categories c ON gc2.category_id = c.id WHERE gc2.game_id = g.id ORDER BY c.id)
          ), '') as category_names
        FROM games g WHERE g.id = ?
      `).get(newGameId);

      return {
        success: true,
        message: `Imported "${title}" (${createdGame?.category_names || 'Uncategorized'}) · Verification: ${verification.verification_status}`,
        game: createdGame,
        verification,
      };
    } catch (err) {
      return reply.code(400).send({ success: false, message: err.message });
    }
  });
}
