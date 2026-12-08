import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.resolve(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'oggames.db');
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON;');

// Initialize core tables
db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    icon TEXT DEFAULT '',
    description TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    description TEXT DEFAULT '',
    developer TEXT DEFAULT '',
    release_date TEXT DEFAULT '',
    game_engine TEXT DEFAULT 'HTML5 / Canvas',
    platforms TEXT DEFAULT 'Browser (Desktop, Mobile, Tablet)',
    orientation TEXT DEFAULT 'Landscape',
    tags TEXT DEFAULT '',
    controls TEXT DEFAULT '[]',
    source_type TEXT DEFAULT 'zip',
    source_provider TEXT DEFAULT '',
    source_url TEXT DEFAULT '',
    category_id INTEGER,
    thumbnail TEXT DEFAULT '',
    game_path TEXT NOT NULL,
    status TEXT DEFAULT 'testing',
    plays_count INTEGER DEFAULT 0,
    likes_count INTEGER DEFAULT 0,
    dislikes_count INTEGER DEFAULT 0,
    health_status TEXT DEFAULT 'healthy',
    verification_status TEXT DEFAULT 'pending',
    verification_notes TEXT DEFAULT '[]',
    size_kb INTEGER DEFAULT 0,
    is_featured INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS game_issues (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id INTEGER NOT NULL,
    slug TEXT NOT NULL,
    source TEXT DEFAULT 'runtime',
    severity TEXT DEFAULT 'error',
    issue_type TEXT NOT NULL,
    message TEXT NOT NULL,
    asset_url TEXT DEFAULT '',
    solution TEXT DEFAULT '',
    status TEXT DEFAULT 'open',
    occurrences INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS game_categories (
    game_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    PRIMARY KEY (game_id, category_id),
    FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT DEFAULT '',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    subject TEXT DEFAULT 'General Inquiry',
    message TEXT NOT NULL,
    status TEXT DEFAULT 'unread',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

db.exec('DROP TABLE IF EXISTS analytics_events;');

// Safe forward migrations for games table
const existingCols = new Set(
  db.prepare('PRAGMA table_info(games)').all().map((col) => col.name)
);

const requiredGameCols = [
  ['developer', "TEXT DEFAULT ''"],
  ['release_date', "TEXT DEFAULT ''"],
  ['game_engine', "TEXT DEFAULT 'HTML5 / Canvas'"],
  ['platforms', "TEXT DEFAULT 'Browser (Desktop, Mobile, Tablet)'"],
  ['orientation', "TEXT DEFAULT 'Landscape'"],
  ['tags', "TEXT DEFAULT ''"],
  ['controls', "TEXT DEFAULT '[]'"],
  ['source_type', "TEXT DEFAULT 'zip'"],
  ['source_provider', "TEXT DEFAULT ''"],
  ['source_url', "TEXT DEFAULT ''"],
  ['likes_count', 'INTEGER DEFAULT 0'],
  ['dislikes_count', 'INTEGER DEFAULT 0'],
  ['health_status', "TEXT DEFAULT 'healthy'"],
  ['verification_status', "TEXT DEFAULT 'pending'"],
  ['verification_notes', "TEXT DEFAULT '[]'"],
  ['size_kb', 'INTEGER DEFAULT 0'],
];

for (const [colName, colDef] of requiredGameCols) {
  if (!existingCols.has(colName)) {
    db.exec(`ALTER TABLE games ADD COLUMN ${colName} ${colDef};`);
  }
}

// Backfill source_provider on pre-existing games migrated from earlier DB versions
db.exec(`
  UPDATE games SET source_provider = CASE
    WHEN source_url LIKE '%gamemonetize%' THEN 'GameMonetize'
    WHEN source_url LIKE '%onlinegames%' OR source_url LIKE '%wgplayground%' THEN 'OnlineGames.io'
    WHEN source_type = 'itch' THEN 'Itch.io'
    WHEN source_type = 'httrack' THEN 'WinHTTrack'
    WHEN source_type = 'github' THEN 'GitHub'
    WHEN source_type = 'embed' THEN 'External Embed URL'
    ELSE 'Direct ZIP Upload'
  END
  WHERE source_provider IS NULL OR TRIM(source_provider) = '';
`);

// Seed base categories only when categories table is empty, plus ensure high-demand keyword hubs exist
const insertCat = db.prepare('INSERT OR IGNORE INTO categories (name, slug, icon, description) VALUES (?, ?, ?, ?)');
const { count } = db.prepare('SELECT COUNT(*) as count FROM categories').get();
if (count === 0) {
  const baseCats = [
    ['Action', 'action', 'bi-lightning', 'Fast-paced action, combat, and survival browser games'],
    ['Racing', 'racing', 'bi-car-front', 'High-speed racing, drifting, and track championship games'],
    ['Puzzle', 'puzzle', 'bi-puzzle', 'Brain teasers, logic challenges, and matching games'],
    ['Arcade', 'arcade', 'bi-joystick', 'Classic retro, endless runner, and instant arcade hits'],
    ['Shooter', 'shooter', 'bi-crosshair', 'FPS, sniper, and tactical online shooting games'],
    ['Adventure', 'adventure', 'bi-compass', 'Exploration, quest, and story-driven HTML5 games'],
  ];
  for (const cat of baseCats) {
    insertCat.run(...cat);
  }
}

const highTrafficCats = [
  ['Car Games', 'car-games', 'bi-car-front-fill', 'Play free online car games, drifting, street racing, and parking simulators on OG Gamz'],
  ['Bus Games', 'bus-games', 'bi-bus-front', 'Drive city coaches, highway transit buses, and realistic parking routes in free online bus games'],
  ['Multiplayer', 'multiplayer', 'bi-people', 'Play live multiplayer, .io arena, and 2-player online games directly in your browser'],
  ['Sports', 'sports', 'bi-trophy', 'Soccer, basketball, cricket, and arcade sports browser games with zero downloads'],
];
for (const cat of highTrafficCats) {
  insertCat.run(...cat);
}

// Seed default site settings if missing
const defaultSettings = {
  site_name: 'OG Gamz',
  tagline: 'Play Free Online Browser Games',
  site_url: 'https://oggamz.com',
  contact_email: 'support@oggamz.com',
  meta_title: 'OG Gamz - Free Online Games, Car Games, Bus Games & OG Games',
  meta_description: 'Play free online games, online car games, bus games, and OG games instantly at OG Gamz (oggamz.com). No downloads required.',
  ga_measurement_id: '',
  clarity_project_id: '',
  adsense_client_id: '',
  adsense_slot_id: '',
  adsense_enabled: 'false',
  adsense_verification_meta: 'true',
  custom_ads_txt: '',
  show_category_bar: 'true',
  show_play_next: 'true',
  auto_healer_enabled: 'true',
};

const insertSetting = db.prepare('INSERT OR IGNORE INTO site_settings (key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(defaultSettings)) {
  insertSetting.run(k, v);
}

// Safely upgrade legacy placeholder defaults to oggamz.com if admin has not customized them
db.prepare("UPDATE site_settings SET value = 'OG Gamz' WHERE key = 'site_name' AND value = 'OG Games'").run();
db.prepare("UPDATE site_settings SET value = 'https://oggamz.com' WHERE key = 'site_url' AND value = 'https://oggames.duckdns.org'").run();
db.prepare("UPDATE site_settings SET value = 'OG Gamz - Free Online Games, Car Games, Bus Games & OG Games' WHERE key = 'meta_title' AND value IN ('OG Games - Free Online Browser Games', 'OG Gamz - Free Online Browser Games', 'OG Gamz (oggamz.com) - Free Online Games, Car Games & Bus Games')").run();
db.prepare("UPDATE site_settings SET value = 'Play free online games, online car games, bus games, and OG games instantly at OG Gamz (oggamz.com). No downloads required.' WHERE key = 'meta_description' AND value IN ('Play instant HTML5 & WebGL browser games for free on desktop and mobile. No downloads required.', 'Play curated instant HTML5 & WebGL browser games for free on desktop and mobile at OG Gamz (oggamz.com). No downloads or installs required.', 'Play free online games on OG Gamz (oggamz.com)! Instant HTML5 & WebGL car games, bus games, racing, multiplayer, and arcade hits with no downloads.')").run();

export default db;
