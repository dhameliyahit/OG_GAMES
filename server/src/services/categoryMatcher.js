import db from '../db/database.js';

// Base genre synonym families mapped by normalized keyword
const SYNONYM_FAMILIES = {
  action: ['action', 'fight', 'fighting', 'combat', 'battle', 'brawl', 'hero', 'ninja', 'warrior', 'sword', 'survival', 'ragdoll', 'stickman', 'platformer', 'parkour'],
  racing: ['racing', 'race', 'drift', 'drifting', 'speed', 'kart', 'moto', 'motorcycle', 'bike', 'rally', 'formula', 'asphalt', 'highway', 'track', 'stunt', 'turbo'],
  car: ['car', 'cars', 'driving', 'drive', 'vehicle', 'truck', 'parking', 'taxi', 'bus', 'drift', 'highway', 'traffic', 'race', 'racing', 'auto'],
  shooter: ['shooter', 'shooting', 'shoot', 'fps', 'tps', 'sniper', 'gun', 'guns', 'weapon', 'weapons', 'bullet', 'war', 'army', 'tank', 'zombie', 'combat'],
  puzzle: ['puzzle', 'brain', 'logic', 'match', 'match3', 'tetris', 'sudoku', 'chess', 'quiz', 'word', 'memory', 'card', 'solitaire', 'mahjong', 'merge', 'escape', 'maze', 'block'],
  arcade: ['arcade', 'retro', 'classic', 'endless', 'runner', 'tap', 'highscore', 'pinball', 'pong', 'brick', 'snake', 'pacman', 'casual', 'hypercasual'],
  adventure: ['adventure', 'rpg', 'quest', 'explore', 'exploration', 'story', 'dungeon', 'island', 'treasure', 'mystery', 'fantasy'],
  sports: ['sports', 'sport', 'soccer', 'football', 'basketball', 'tennis', 'golf', 'baseball', 'cricket', 'boxing', 'pool', 'billiards', 'bowling', 'ski', 'skate'],
  strategy: ['strategy', 'tower', 'defense', 'td', 'rts', 'empire', 'kingdom', 'tactics', 'tycoon', 'management', 'chess', 'war'],
  multiplayer: ['multiplayer', '2-player', 'two-player', 'coop', 'pvp', 'online', 'io', 'friends', 'mmorpg', 'lobby'],
  horror: ['horror', 'scary', 'zombie', 'zombies', 'ghost', 'spooky', 'nightmare', 'creepy'],
  simulation: ['simulation', 'simulator', 'sim', 'tycoon', 'farming', 'cooking', 'flight', 'city', 'builder'],
  kids: ['kids', 'coloring', 'dressup', 'dress', 'educational', 'cute', 'animal', 'pets'],
  trc: ['trc', 'truck', 'track', 'racing', 'race', 'car', 'cars', 'driving', 'offroad', 'drift'],
  truck: ['truck', 'trc', 'racing', 'driving', 'car', 'offroad', 'monster', 'cargo'],
  bus: ['bus', 'coach', 'transit', 'driving', 'simulator', 'parking', 'traffic', 'city', 'driver'],
  fps: ['fps', 'shooter', 'shooting', 'gun', 'sniper', 'combat'],
  td: ['td', 'tower', 'defense', 'strategy'],
  '2p': ['2p', '2-player', 'multiplayer', 'coop', 'pvp', 'friends'],
};

/**
 * Expand a single category row into all searchable keywords (used by Auto-Fetch filtering)
 */
export const expandCategorySearchTerms = (cat) => {
  if (!cat) return [];
  const profile = buildCategoryKeywords(cat);
  return [...new Set([profile.exactSlug, profile.exactName, ...profile.coreWords, ...profile.keywords])].filter(Boolean);
};

const tokenize = (text) => {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
};

/**
 * Expand a DB category into a set of matching keywords using its name, slug, description & synonym families
 */
const buildCategoryKeywords = (cat) => {
  const words = new Set([
    ...tokenize(cat.name),
    ...tokenize(cat.slug),
    ...tokenize(cat.description),
  ]);

  const stopWords = new Set(['games', 'game', 'and', 'for', 'the', 'with', 'play', 'free', 'best']);
  const coreWords = [...words].filter((w) => !stopWords.has(w));

  const expanded = new Set(coreWords);
  for (const w of coreWords) {
    if (SYNONYM_FAMILIES[w]) {
      SYNONYM_FAMILIES[w].forEach((syn) => expanded.add(syn));
    }
    for (const [familyKey, list] of Object.entries(SYNONYM_FAMILIES)) {
      if (w === familyKey || list.includes(w)) {
        list.forEach((syn) => expanded.add(syn));
      }
    }
  }

  return {
    exactSlug: cat.slug.toLowerCase().trim(),
    exactName: cat.name.toLowerCase().trim(),
    coreWords: new Set(coreWords),
    keywords: expanded,
  };
};

/**
 * Match a game's metadata against ALL existing categories in SQLite (supports multi-category matching)
 */
export const matchCategoriesForGame = (
  { title = '', description = '', tags = '', category = '' },
  allDbCategories = null
) => {
  const categories = allDbCategories || db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
  if (!categories || categories.length === 0) {
    return { matchedIds: [], matchedNames: [] };
  }

  const rawCategoryTokens = tokenize(category);
  const rawCategoryLower = String(category || '').toLowerCase().trim();
  const tagTokens = tokenize(tags);
  const titleTokens = tokenize(title);
  const descTokens = tokenize(description);

  const tagSet = new Set(tagTokens);
  const titleSet = new Set(titleTokens);
  const rawCatSet = new Set(rawCategoryTokens);

  const scored = categories.map((cat) => {
    const profile = buildCategoryKeywords(cat);
    let score = 0;

    // 1. Exact category string / slug match
    if (rawCategoryLower && (rawCategoryLower === profile.exactName || rawCategoryLower === profile.exactSlug)) {
      score += 20;
    }

    // 2. Category words in incoming category field (e.g. "Car" matches "Car Games", "Shooting" -> "Shooter")
    for (const t of rawCatSet) {
      if (profile.coreWords.has(t)) score += 12;
      else if (profile.keywords.has(t)) score += 9;
    }

    // 3. Tags overlap
    let tagHits = 0;
    for (const t of tagSet) {
      if (profile.coreWords.has(t)) {
        score += 7;
        tagHits++;
      } else if (profile.keywords.has(t)) {
        score += 4;
        tagHits++;
      }
    }

    // 4. Title overlap (e.g. "SunSet Car Racing" -> matches Car Games AND Racing!)
    for (const t of titleSet) {
      if (profile.coreWords.has(t)) score += 6;
      else if (profile.keywords.has(t)) score += 3;
    }

    // 5. Description overlap (capped so long prose doesn't dominate)
    let descHits = 0;
    const matchedDesc = new Set();
    for (const t of descTokens) {
      if (!matchedDesc.has(t) && profile.coreWords.has(t)) {
        matchedDesc.add(t);
        descHits += 2;
      }
    }
    score += Math.min(descHits, 6);

    // Bonus for hitting multiple signals
    if (tagHits >= 2) score += 2;

    return { cat, score };
  });

  // Sort by highest confidence score
  scored.sort((a, b) => b.score - a.score);

  // Select all strongly matching categories (score >= 6), max 4 per game
  let selected = scored.filter((s) => s.score >= 6).slice(0, 4);

  // Fallback to top match if threshold wasn't crossed cleanly
  if (selected.length === 0 && scored[0] && scored[0].score > 0) {
    selected = [scored[0]];
  } else if (selected.length === 0) {
    const arcade = categories.find((c) => c.slug === 'arcade' || c.slug === 'action');
    selected = arcade ? [{ cat: arcade, score: 1 }] : [scored[0]];
  }

  return {
    matchedIds: selected.map((s) => s.cat.id),
    matchedNames: selected.map((s) => s.cat.name),
  };
};

const PORTAL_WRAPPER_TOKENS = new Set([
  'og', 'oggamz', 'gamz', 'oggames', 'game', 'games', 'online', 'free', 'play', 'browser', 'web', 'html5', 'best', 'top', 'new',
]);

const singularize = (w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);

/**
 * Filter & rank games for natural queries like "online car game", "bus games", "og games", or "games og".
 */
export const scoreAndFilterGamesByQuery = (games = [], rawQuery = '') => {
  const cleanRaw = String(rawQuery || '').toLowerCase().trim();
  if (!cleanRaw || !Array.isArray(games) || games.length === 0) return games;

  const allTokens = tokenize(cleanRaw);
  if (allTokens.length === 0) return games;

  const intentTokens = allTokens.filter((t) => !PORTAL_WRAPPER_TOKENS.has(t));
  // Broad portal/brand queries ("og games", "games og", "online games", "free games", "oggamz")
  if (intentTokens.length === 0) {
    return games;
  }

  const expandedGroups = intentTokens.map((tok) => {
    const base = singularize(tok);
    const syns = new Set([tok, base, `${base}s`]);
    for (const [key, list] of Object.entries(SYNONYM_FAMILIES)) {
      if (tok === key || base === key || list.includes(tok) || list.includes(base)) {
        syns.add(key);
        list.forEach((s) => syns.add(s));
      }
    }
    return { exact: tok, base, syns: [...syns] };
  });

  const ranked = [];
  for (let i = 0; i < games.length; i++) {
    const g = games[i];
    const titleLower = String(g.title || '').toLowerCase();
    const catLower = `${g.category_names || ''} ${g.category_slugs || ''}`.toLowerCase();
    const tagsLower = String(g.tags || '').toLowerCase();
    const descLower = String(g.description || '').toLowerCase();
    const combinedAll = `${titleLower} ${catLower} ${tagsLower} ${descLower}`;

    let score = 0;
    if (titleLower.includes(cleanRaw)) score += 25;
    else if (combinedAll.includes(cleanRaw)) score += 12;

    let directTokenHits = 0;
    let synGroupHits = 0;

    for (const group of expandedGroups) {
      let matchedDirect = false;
      if (titleLower.includes(group.exact) || titleLower.includes(group.base)) {
        score += 12;
        matchedDirect = true;
      } else if (catLower.includes(group.exact) || catLower.includes(group.base)) {
        score += 10;
        matchedDirect = true;
      } else if (tagsLower.includes(group.exact) || tagsLower.includes(group.base)) {
        score += 8;
        matchedDirect = true;
      } else if (descLower.includes(group.exact) || descLower.includes(group.base)) {
        score += 4;
        matchedDirect = true;
      }

      if (matchedDirect) {
        directTokenHits++;
        synGroupHits++;
        continue;
      }

      // Check related synonym words (e.g. "car" -> "racing" / "drift" / "driving")
      const hitSyn = group.syns.find((syn) => titleLower.includes(syn) || catLower.includes(syn) || tagsLower.includes(syn));
      if (hitSyn) {
        score += titleLower.includes(hitSyn) ? 5 : 4;
        synGroupHits++;
      } else if (group.syns.some((syn) => descLower.includes(syn))) {
        score += 2;
        synGroupHits++;
      }
    }

    if (synGroupHits === expandedGroups.length && directTokenHits === expandedGroups.length) {
      score += 6;
    }

    if (score > 0) {
      ranked.push({ game: g, score, idx: i });
    }
  }

  ranked.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
  return ranked.map((r) => r.game);
};
