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
