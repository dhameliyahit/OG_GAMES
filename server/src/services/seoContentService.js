import db from '../db/database.js';
import { matchCategoriesForGame } from './categoryMatcher.js';

export const countWords = (text) =>
  String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

/**
 * Compute natural starter likes (18–64) for newly imported or uploaded games.
 */
export const getStarterLikesForGame = (title = '', slug = '') => {
  const seed = `${String(title || '').trim()}:${String(slug || '').trim()}` || 'oggamz-game';
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = ((h << 5) - h + seed.charCodeAt(i)) | 0;
  }
  return 18 + (Math.abs(h) % 47);
};

export const cleanSeoTitle = (rawTitle = '') => {
  return String(rawTitle || '')
    .replace(/\s*[-|–—]\s*(?:Play Free Online|Free Online Game|OnlineGames\.io|GameMonetize|Itch\.io).*$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

const GENRE_PLAY_GUIDES = [
  {
    match: /bus|coach|transit|truck|parking/i,
    focus: 'precision steering, route navigation, and realistic vehicle handling',
    gameplayTip:
      'Watch your mirrors and turning radius carefully around tight city intersections, maintain safe braking distances near passenger stops, and time traffic lights cleanly to score higher route bonuses without collisions.',
    tags: ['bus games', 'driving simulator', 'parking', '3d driving', 'vehicle'],
    defaultControls: [
      { keys: 'W / A / S / D or Arrows', action: 'Drive & Steer' },
      { keys: 'Spacebar', action: 'Brake / Handbrake' },
      { keys: 'C', action: 'Switch Camera View' },
    ],
  },
  {
    match: /car|rac|drift|highway|f1|moto|bike|stunt/i,
    focus: 'high-speed cornering, responsive throttle control, and drift mastery',
    gameplayTip:
      'Feather the brake before sharp apexes to initiate smooth drifts, save turbo boosts for long straightaways, and learn each track layout to shave crucial seconds off your lap record.',
    tags: ['car games', 'racing games', 'drift', '3d racing', 'speed'],
    defaultControls: [
      { keys: 'W / A / S / D or Arrows', action: 'Accelerate, Brake & Steer' },
      { keys: 'Spacebar', action: 'Handbrake / Drift' },
      { keys: 'Shift', action: 'Nitro / Gear Up' },
    ],
  },
  {
    match: /shoot|fps|sniper|gun|battle|combat|war|zombie/i,
    focus: 'sharp aim, smart positioning, and tactical weapon timing',
    gameplayTip:
      'Keep moving between cover points, reload during safe windows between waves, and aim carefully for high-value headshots or weak points to clear objectives faster with minimal damage.',
    tags: ['shooter games', 'fps', 'action', 'combat', 'aim'],
    defaultControls: [
      { keys: 'W / A / S / D', action: 'Move Character' },
      { keys: 'Mouse / Left Click', action: 'Aim & Shoot' },
      { keys: 'R', action: 'Reload Weapon' },
    ],
  },
  {
    match: /puzzl|brain|logic|match|tetris|sudoku|word|escape|maze/i,
    focus: 'pattern recognition, forward planning, and logical problem solving',
    gameplayTip:
      'Scan the entire board before making your first move, prioritize clearing blocked corners early, and look two or three steps ahead to set up high-scoring chain combinations.',
    tags: ['puzzle games', 'brain teaser', 'logic', 'strategy', 'casual'],
    defaultControls: [
      { keys: 'Mouse / Tap', action: 'Select & Place' },
      { keys: 'Arrow Keys', action: 'Navigate / Rotate' },
    ],
  },
  {
    match: /multiplayer|2-?player|io|pvp|coop|online/i,
    focus: 'competitive arena awareness and fast player-versus-player reactions',
    gameplayTip:
      'Control resource zones early, anticipate opponent movement paths before committing to attacks, and stay agile in crowded arenas to climb to the top of the live scoreboard.',
    tags: ['multiplayer games', 'online games', 'competitive', 'arena', 'pvp'],
    defaultControls: [
      { keys: 'W / A / S / D or Arrows', action: 'Move' },
      { keys: 'Mouse / Space', action: 'Primary Action' },
    ],
  },
  {
    match: /action|adv|arcade|sport|soccer|football|basketball|platformer|parkour/i,
    focus: 'snappy reflexes, clean timing, and escalating stage challenges',
    gameplayTip:
      'Master movement rhythm during early stages, collect power-ups whenever safe, and anticipate hazard patterns so you can string together long high-score runs.',
    tags: ['arcade games', 'action games', 'html5', 'instant play', 'free online'],
    defaultControls: [
      { keys: 'Arrow Keys / WASD', action: 'Move' },
      { keys: 'Spacebar / Click', action: 'Jump / Action' },
    ],
  },
];

const pickGenreProfile = (haystack) =>
  GENRE_PLAY_GUIDES.find((g) => g.match.test(haystack)) || GENRE_PLAY_GUIDES[GENRE_PLAY_GUIDES.length - 1];

const LEAKED_BRAND_SRC = '\\b(?:OnlineGames\\.io|GameMonetize|FreezeNova|CrazyGames|Poki|Itch\\.io|WGPlayground|Y8\\.com|Kizi|Friv|Miniclip|Kongregate|Armor\\s*Games)\\b';
const LEAKED_BRAND_PATTERN = new RegExp(LEAKED_BRAND_SRC, 'gi');
const LEAKED_BRAND_TEST = new RegExp(LEAKED_BRAND_SRC, 'i');

export const cleanSourceProse = (text, title = '') => {
  const cleanTitle = String(title || '').trim();
  let out = String(text || '');
  if (cleanTitle) {
    out = out.replace(new RegExp(`^About\\s+${cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), '');
  }
  return out
    .replace(/^(?:Developed by\s+[^,]+,\s*)+/i, '')
    .replace(/\b(?:on|at)\s+(?:OnlineGames\.io|GameMonetize|Itch\.io|CrazyGames|Poki|FreezeNova|Y8|Kizi|Friv|Miniclip|Kongregate)\b/gi, 'directly in your browser')
    .replace(LEAKED_BRAND_PATTERN, 'OG Gamz')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
};

export const hasSourceLeakOrBoilerplate = (text = '') =>
  /^(?:Developed by\s+[^,]+,\s*){2,}/i.test(String(text || '').trim()) || LEAKED_BRAND_TEST.test(String(text || ''));

const CLOSING_VARIANTS = [
  ({ title, engine, platforms }) =>
    `Built with ${engine}, ${title} loads quickly inside modern desktop and mobile web browsers (${platforms}) on OG Gamz without downloads or sign-ups. Click fullscreen or press F for a larger view, toggle audio anytime, and bookmark it to your Favorites Drawer.`,
  ({ title, engine, platforms }) =>
    `Optimized for instant browser sessions on ${platforms}, ${title} runs natively on ${engine} right inside Chrome, Safari, Edge, and Firefox at oggamz.com. Save it to your favorites or revisit anytime from your Recently Played list.`,
  ({ title, engine, platforms }) =>
    `No installers or APKs needed — launch ${title} directly at OG Gamz with ${engine} support across ${platforms}. Switch to fullscreen with F during intense runs or mute sound effortlessly from the bottom player bar.`,
  ({ title, engine, platforms }) =>
    `Play ${title} anytime on ${platforms} with crisp ${engine} performance directly inside your browser. Bookmark your favorite sessions on oggamz.com and use fullscreen mode whenever you want distraction-free focus.`,
];

const CONTROL_INTROS = [
  ({ title, ctrlSummary }) => `Master ${title} quickly using ${ctrlSummary}.`,
  ({ title, ctrlSummary }) => `Getting around in ${title} is responsive with ${ctrlSummary}.`,
  ({ title, ctrlSummary }) => `Controls in ${title} stay intuitive via ${ctrlSummary}.`,
  ({ title, ctrlSummary }) => `Keep full command in ${title} using ${ctrlSummary}.`,
];

const hashIndex = (str, len) => {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % len;
};

/**
 * Generate a 150–210 word SEO-optimized description, cleaned title, tags & starter controls
 */
export const generateSeoGameDraft = (input = {}, dbCategories = null, options = {}) => {
  const { rewriteOriginal = false } = options || {};
  const cats = dbCategories || db.prepare('SELECT * FROM categories ORDER BY name ASC').all();
  const title = cleanSeoTitle(input.title || '') || 'Untitled Browser Game';

  const existingDesc = cleanSourceProse(input.description || '', title);
  const existingTags = String(input.tags || '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  // Resolve category names (from IDs or strings)
  let categoryNames = [];
  if (Array.isArray(input.categoryIds) && input.categoryIds.length > 0) {
    const idSet = new Set(input.categoryIds.map(Number));
    categoryNames = cats.filter((c) => idSet.has(c.id)).map((c) => c.name);
  } else if (typeof input.category_names === 'string' && input.category_names.trim()) {
    categoryNames = input.category_names.split(',').map((s) => s.trim()).filter(Boolean);
  }

  const catMatch = matchCategoriesForGame(
    {
      title,
      description: existingDesc,
      tags: existingTags.join(', '),
      category: categoryNames.join(', '),
    },
    cats
  );

  const finalCatIds =
    Array.isArray(input.categoryIds) && input.categoryIds.length > 0
      ? input.categoryIds.map(Number).filter(Boolean)
      : catMatch.matchedIds;

  const finalCatNames = categoryNames.length > 0 ? categoryNames : catMatch.matchedNames;
  const genreLabel = finalCatNames.length > 0 ? finalCatNames.slice(0, 2).join(' and ') : 'Arcade';

  const haystack = `${title} ${genreLabel} ${existingTags.join(' ')} ${existingDesc}`;
  const profile = pickGenreProfile(haystack);

  let controlsArr = [];
  if (Array.isArray(input.controls)) {
    controlsArr = input.controls.filter((c) => c && (c.keys || c.action));
  } else if (typeof input.controls === 'string' && input.controls.trim()) {
    try {
      const parsed = JSON.parse(input.controls);
      if (Array.isArray(parsed)) controlsArr = parsed.filter((c) => c && (c.keys || c.action));
    } catch {
      controlsArr = [];
    }
  }
  if (controlsArr.length === 0) {
    controlsArr = profile.defaultControls;
  }

  const ctrlSummary = controlsArr
    .slice(0, 3)
    .map((c) => `${c.keys} (${c.action})`)
    .join(', ');

  const cleanDev = String(input.developer || '')
    .replace(LEAKED_BRAND_PATTERN, '')
    .trim();
  const devText =
    cleanDev && !/no developer|html5 studio|online studio|og gamz|og games/i.test(cleanDev)
      ? `Developed by ${cleanDev}, `
      : '';

  const engine = input.game_engine || 'HTML5 / WebGL';
  const platforms = input.platforms || 'Desktop, Tablet, and Mobile browsers';

  const idx = hashIndex(title, 4);
  const genreLower = genreLabel.toLowerCase();
  const keepOriginalSnippet = !rewriteOriginal && countWords(existingDesc) >= 18;
  const introCore = keepOriginalSnippet
    ? existingDesc
    : `${devText}${title} is an instant-play free online ${genreLower} game you can launch directly in your web browser with ${profile.focus}. Jump straight into the action with quick startup, smooth pacing, and responsive browser arcade flow from the very first stage.`;

  const p1 = keepOriginalSnippet ? `${devText}${introCore}` : introCore;

  const p2 = `${CONTROL_INTROS[idx]({ title, ctrlSummary })} ${profile.gameplayTip}`;

  const p3 = CLOSING_VARIANTS[(idx + 1) % CLOSING_VARIANTS.length]({ title, engine, platforms });

  let combined = `${p1}\n\n${p2}\n\n${p3}`;

  // Guarantee minimum 152 words using varied non-repetitive tips if concise
  const extraNotes = [
    `Whether you have five minutes or an hour, ${title} offers replayable stages and instant restarts right in your browser.`,
    `Newcomers can pick up the basics within seconds, while returning players can chase cleaner runs and higher scores in ${title}.`,
    `Smooth browser frame pacing keeps ${title} responsive whether you play on keyboard and mouse or touchscreen devices.`,
    `Bookmark ${title} on OG Gamz to track your sessions in Recently Played and jump back in with a single click.`,
  ];
  let noteStep = 0;
  while (countWords(combined) < 152 && noteStep < extraNotes.length) {
    combined += ` ${extraNotes[(idx + 2 + noteStep) % extraNotes.length]}`;
    noteStep += 1;
  }

  // Build rich clean SEO tag list (10-12 unique tags max targeting high-volume & related queries)
  const mergedTags = [
    ...new Set([
      ...existingTags,
      ...finalCatNames.map((n) => n.toLowerCase()),
      ...profile.tags,
      'online games',
      'free online game',
      'browser game',
      'og games',
    ]),
  ]
    .filter((t) => t && t.length >= 2 && t !== 'blog' && t !== 'free')
    .slice(0, 12);

  return {
    suggestedTitle: title,
    suggestedDescription: combined,
    wordCount: countWords(combined),
    suggestedTags: mergedTags.join(', '),
    suggestedControls: controlsArr,
    matchedCategoryIds: finalCatIds,
    matchedCategoryNames: finalCatNames,
    seoHeadlinePreview: `${title} - Play Free Online Game | OG Gamz`,
  };
};
