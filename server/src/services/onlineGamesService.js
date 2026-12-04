import { matchCategoriesForGame } from './categoryMatcher.js';

// Primary OnlineGames.io navigation categories (used as fallback + canonical label mapping)
export const ONLINEGAMES_PRIMARY_CATEGORIES = [
  { slug: '2-player', name: '2 Player', description: 'Two player and local versus browser games' },
  { slug: '2d', name: '2D', description: 'Classic 2D side-scrolling and flat perspective games' },
  { slug: '3d', name: '3D', description: '3D WebGL and Unity browser games' },
  { slug: 'action', name: 'Action', description: 'Fast-paced combat, survival, and reflex games' },
  { slug: 'adventure', name: 'Adventure', description: 'Exploration, story, and quest browser games' },
  { slug: 'arcade', name: 'Arcade', description: 'High-score arcade and quick endless challenges' },
  { slug: 'car', name: 'Car', description: 'Car driving, stunts, parking, and traffic games' },
  { slug: 'clicker', name: 'Clicker', description: 'Idle clicker and incremental upgrade games' },
  { slug: 'crazy', name: 'Crazy', description: 'Wild physics, ragdoll, and sandbox fun games' },
  { slug: 'drift', name: 'Drift', description: 'Drifting, tire smoke, and track racing games' },
  { slug: 'driving', name: 'Driving', description: 'Highway, truck, bus, and offroad driving games' },
  { slug: 'girl', name: 'Girl', description: 'Fashion, makeover, cooking, and dress-up games' },
  { slug: 'io-games', name: '.io Games', description: 'Real-time multiplayer arena .io games' },
  { slug: 'kids', name: 'Kids', description: 'Family-friendly and colorful browser games for kids' },
  { slug: 'minecraft', name: 'Minecraft', description: 'Voxel block-building, mining, and craft games' },
  { slug: 'mobile', name: 'Mobile', description: 'Touch-friendly games built for phones and tablets' },
  { slug: 'multiplayer', name: 'Multiplayer', description: 'Online PvP and co-op multiplayer games' },
  { slug: 'pixel', name: 'Pixel', description: 'Retro pixel-art and indie browser games' },
  { slug: 'puzzle', name: 'Puzzle', description: 'Logic, brain teasers, match-3, and board puzzles' },
  { slug: 'racing', name: 'Racing', description: 'High-speed street, track, bike, and F1 racing games' },
  { slug: 'shooting', name: 'Shooting', description: 'FPS, sniper, arena shooters, and battle games' },
  { slug: 'simulator', name: 'Simulator', description: 'Vehicle, life, tycoon, and flight simulation games' },
  { slug: 'sniper', name: 'Sniper', description: 'Long-range sharpshooter and tactical aim games' },
  { slug: 'sports', name: 'Sports', description: 'Soccer, basketball, boxing, and tournament sports' },
  { slug: 'strategy', name: 'Strategy', description: 'Tower defense, war tactics, and base building games' },
];

// Map OnlineGames.io tag slugs to existing canonical OG Games slugs if already present
const SLUG_EQUIVALENTS = {
  car: ['car', 'car-games'],
  shooting: ['shooting', 'shooter'],
  'first-person-shooter': ['shooting', 'shooter'],
  simulator: ['simulator', 'simulation'],
};

const toSlug = (val) =>
  String(val || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const decodeHtmlEntities = (str) =>
  String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');

const stripTags = (html) =>
  decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

const formatReleaseDate = (iso) => {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

/**
 * Fetch primary categories live from OnlineGames.io navigation, falling back to curated list
 */
export const fetchOnlineGamesCategories = async () => {
  const bySlug = new Map(ONLINEGAMES_PRIMARY_CATEGORIES.map((c) => [c.slug, c]));

  try {
    const res = await fetch('https://www.onlinegames.io/', {
      headers: { 'User-Agent': 'Mozilla/5.0 OGGames-Sync/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      const navMatch = html.match(/<nav[^>]*>[\s\S]*?<\/nav>/i);
      const scope = navMatch ? navMatch[0] : html;
      const matches = [...scope.matchAll(/href=["'](?:https:\/\/www\.onlinegames\.io)?\/t\/([^/"']+)\/["'][^>]*>([^<]+)<\/a>/gi)];
      for (const m of matches) {
        const slug = toSlug(m[1]);
        const name = stripTags(m[2]);
        if (!slug || !name || slug === 'blog' || slug === 'free') continue;
        if (!bySlug.has(slug)) {
          bySlug.set(slug, {
            slug,
            name,
            description: `${name} online browser games`,
          });
        }
      }
    }
  } catch {
    // Graceful fallback to ONLINEGAMES_PRIMARY_CATEGORIES
  }

  return [...bySlug.values()];
};

/**
 * Sync OnlineGames.io categories into local SQLite without duplicating equivalent categories
 */
export const syncOnlineGamesCategories = (db, categoryList = ONLINEGAMES_PRIMARY_CATEGORIES) => {
  const existing = db.prepare('SELECT * FROM categories').all();
  const slugSet = new Set(existing.map((c) => c.slug.toLowerCase()));
  const nameSet = new Set(existing.map((c) => c.name.toLowerCase()));

  const insert = db.prepare('INSERT INTO categories (name, slug, icon, description) VALUES (?, ?, ?, ?)');
  const created = [];

  for (const cat of categoryList) {
    const cleanSlug = toSlug(cat.slug || cat.name);
    const cleanName = String(cat.name || '').trim();
    if (!cleanSlug || !cleanName) continue;

    const eqSlugs = SLUG_EQUIVALENTS[cleanSlug] || [cleanSlug];
    const alreadyExists =
      eqSlugs.some((s) => slugSet.has(s)) ||
      nameSet.has(cleanName.toLowerCase());

    if (!alreadyExists) {
      const info = insert.run(cleanName, cleanSlug, '', cat.description || '');
      const row = {
        id: Number(info.lastInsertRowid),
        name: cleanName,
        slug: cleanSlug,
        description: cat.description || '',
      };
      created.push(row);
      slugSet.add(cleanSlug);
      nameSet.add(cleanName.toLowerCase());
    }
  }

  const allCategories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
  return { created, total: allCategories.length, categories: allCategories };
};

/**
 * Parse structured controls from OnlineGames.io HTML (supports both <table> and <ul> lists)
 */
const parseControlsFromHtml = (html) => {
  const controls = [];
  const ctrlSectionMatch = html.match(/<h[23][^>]*>[^<]*(?:Controls|How to Play)[^<]*<\/h[23]>([\s\S]*?)(?=<h[23][^>]*>|<\/div>|<\/article>)/i);
  const scope = ctrlSectionMatch ? ctrlSectionMatch[1] : '';

  if (scope) {
    // Case 1: HTML Table (Action | Control)
    const tableRows = [...scope.matchAll(/<tr[^>]*>\s*<t[dh][^>]*>([\s\S]*?)<\/t[dh]>\s*<t[dh][^>]*>([\s\S]*?)<\/t[dh]>\s*<\/tr>/gi)];
    if (tableRows.length > 0) {
      for (const r of tableRows) {
        const col1 = stripTags(r[1]);
        const col2 = stripTags(r[2]);
        if (!col1 || !col2) continue;
        if (/^(action|controls?)$/i.test(col1) && /^(control|keys?)$/i.test(col2)) continue;
        // OnlineGames.io tables put Action in col1 and Key in col2
        controls.push({ keys: col2, action: col1 });
      }
    }

    // Case 2: Bullet list (<li><strong>WASD:</strong> Move</li>)
    if (controls.length === 0) {
      const listItems = [...scope.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
      for (const li of listItems) {
        const text = stripTags(li[1]);
        const colonIdx = text.indexOf(':');
        if (colonIdx > 0 && colonIdx < 45) {
          const left = text.slice(0, colonIdx).trim();
          const right = text.slice(colonIdx + 1).trim();
          if (left && right) controls.push({ keys: left, action: right });
        }
      }
    }
  }

  // Fallback check across full post entry if table is present right above Developer section
  if (controls.length === 0) {
    const anyRows = [...html.matchAll(/<tr[^>]*>\s*<t[dh][^>]*>([\s\S]*?)<\/t[dh]>\s*<t[dh][^>]*>([\s\S]*?)<\/t[dh]>\s*<\/tr>/gi)];
    let isControlsTable = false;
    for (const r of anyRows) {
      const c1 = stripTags(r[1]);
      const c2 = stripTags(r[2]);
      if (/^action$/i.test(c1) && /^control/i.test(c2)) {
        isControlsTable = true;
        continue;
      }
      if (isControlsTable && c1 && c2) {
        controls.push({ keys: c2, action: c1 });
      }
    }
  }

  return controls.slice(0, 16);
};

/**
 * Clean OnlineGames.io branding from imported text so descriptions read naturally on OG Games
 */
const sanitizeGameText = (text, title = '') => {
  return decodeHtmlEntities(String(text || ''))
    .replace(new RegExp(`^About\\s+${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '')
    .replace(/\b(?:on|at)\s+OnlineGames\.io\b/gi, 'in your browser')
    .replace(/\bOnlineGames\.io\b/gi, 'our portal')
    .replace(/\s+\n/g, '\n')
    .trim();
};

/**
 * Fetch and parse full game page metadata from https://www.onlinegames.io/<slug>/
 */
export const enrichOnlineGamesItem = async (db, baseItem, options = {}) => {
  const { autoCreateCategories = true } = options;
  const pageSlug = toSlug(baseItem.page_slug || baseItem.slug || baseItem.title);
  const pageUrl = `https://www.onlinegames.io/${pageSlug}/`;

  let siteCategories = [];
  let parsedDeveloper = baseItem.developer && baseItem.developer !== 'HTML5 Studio' ? baseItem.developer : '';
  let releaseDate = baseItem.release_date || '';
  let parsedControls = Array.isArray(baseItem.controls) ? baseItem.controls : [];
  let richDescription = sanitizeGameText(baseItem.description || '', baseItem.title || '');
  let bestThumb = baseItem.thumb || '';

  try {
    const res = await fetch(pageUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 OGGames-Sync/1.0' },
      signal: AbortSignal.timeout(8000),
    });

    if (res.ok) {
      const html = await res.text();

      // 1. JSON-LD structured metadata (release date + high-res cover image)
      const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
      if (ldMatch) {
        try {
          const ld = JSON.parse(ldMatch[1]);
          if (ld.datePublished) {
            const formatted = formatReleaseDate(ld.datePublished);
            if (formatted) releaseDate = formatted;
          }
          if (ld.image?.url && /^https?:\/\//i.test(ld.image.url)) {
            bestThumb = ld.image.url;
          }
        } catch {
          // ignore malformed ld+json
        }
      }

      // 2. Game-specific category/tag pills (<ul class="post__tag">...</ul>)
      const postTagBox = html.match(/<ul[^>]*class=["'][^"']*post__tag[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i);
      if (postTagBox) {
        const tagLinks = [...postTagBox[1].matchAll(/href=["'][^"']*\/t\/([^/"']+)\/["'][^>]*>([^<]+)<\/a>/gi)];
        siteCategories = tagLinks
          .map((m) => ({ slug: toSlug(m[1]), name: stripTags(m[2]) }))
          .filter((c) => c.slug && c.name);
      }

      // 3. Controls table / list
      const htmlControls = parseControlsFromHtml(html);
      if (htmlControls.length > 0) {
        parsedControls = htmlControls;
      }

      // 4. Developer section
      const devMatch = html.match(/<h[23][^>]*>\s*Developer\s*<\/h[23]>\s*<p[^>]*>([\s\S]*?)<\/p>/i);
      if (devMatch) {
        const devSentence = stripTags(devMatch[1]);
        const byMatch = devSentence.match(/(?:developed|created|made|built)\s+by\s+([^.]+?)(?:\s+and\s+(?:is|can)\b|\s+in\b|$)/i);
        if (byMatch && byMatch[1]) {
          parsedDeveloper = byMatch[1].trim();
        }
      }

      // 5. Full post entry paragraphs (if richer than embed.json summary)
      const entryMatch = html.match(/<div[^>]*class=["'][^"']*post__entry[^"']*["'][^>]*>([\s\S]*?)<(?:h[23][^>]*>\s*Discover More Games|div[^>]*class=["'][^"']*post__tags)/i);
      if (entryMatch) {
        const cleanParagraphs = [...entryMatch[1].matchAll(/<(?:p|h2|h3|li)[^>]*>([\s\S]*?)<\/(?:p|h2|h3|li)>/gi)]
          .map((m) => stripTags(m[1]))
          .filter((txt) => txt.length > 15 && !/may also like|more games like this/i.test(txt));
        const joined = sanitizeGameText(cleanParagraphs.join('\n\n'), baseItem.title || '');
        if (joined.length > richDescription.length) {
          richDescription = joined;
        }
      }
    }
  } catch {
    // Fall back gracefully to embed.json item metadata if individual page fetch fails
  }

  // Merge tags from embed.json + siteCategories
  const allTagSlugs = new Set([
    ...siteCategories.map((c) => c.slug),
    ...String(baseItem.tags || '')
      .split(',')
      .map((t) => toSlug(t))
      .filter(Boolean),
  ]);

  const primaryBySlug = new Map(ONLINEGAMES_PRIMARY_CATEGORIES.map((c) => [c.slug, c]));

  // Auto-create missing primary categories referenced by this game if enabled
  if (autoCreateCategories) {
    const toEnsure = [];
    for (const slug of allTagSlugs) {
      if (primaryBySlug.has(slug)) {
        toEnsure.push(primaryBySlug.get(slug));
      }
    }
    if (toEnsure.length > 0) {
      syncOnlineGamesCategories(db, toEnsure);
    }
  }

  const dbCategories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
  const matchedIds = new Set(Array.isArray(baseItem.category_ids) ? baseItem.category_ids.map(Number).filter(Boolean) : []);

  // Direct link every matching primary/equivalent category in DB
  for (const cat of dbCategories) {
    const cSlug = cat.slug.toLowerCase();
    const eqMatches = Object.entries(SLUG_EQUIVALENTS).some(
      ([feedSlug, eqList]) => allTagSlugs.has(feedSlug) && eqList.includes(cSlug)
    );
    if (allTagSlugs.has(cSlug) || eqMatches) {
      matchedIds.add(cat.id);
    }
  }

  // Also run keyword matcher for any custom categories (e.g. TRC, FPS, etc.)
  const keywordMatch = matchCategoriesForGame(
    {
      title: baseItem.title || '',
      description: richDescription,
      tags: [...allTagSlugs].join(', '),
      category: siteCategories.map((c) => c.name).join(', '),
    },
    dbCategories
  );
  for (const id of keywordMatch.matchedIds) {
    matchedIds.add(id);
  }

  const tagsStr = siteCategories.length > 0
    ? siteCategories.map((c) => c.name.toLowerCase()).join(', ')
    : String(baseItem.tags || '');

  const isUnity = allTagSlugs.has('unity') || allTagSlugs.has('3d');
  const isMobile = allTagSlugs.has('mobile');

  return {
    description: richDescription,
    developer: parsedDeveloper || 'Online Studio',
    release_date: releaseDate || formatReleaseDate(new Date().toISOString()),
    game_engine: isUnity ? 'HTML5 / WebGL / Unity' : 'HTML5 / Canvas',
    platforms: isMobile ? 'Browser (Desktop, Mobile, Tablet)' : 'Browser (Desktop, Tablet)',
    controls: parsedControls,
    thumb: bestThumb,
    tags: tagsStr,
    category_ids: [...matchedIds],
    source_provider: 'OnlineGames.io',
  };
};
