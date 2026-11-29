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

// Initialize tables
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
    category_id INTEGER,
    thumbnail TEXT DEFAULT '',
    game_path TEXT NOT NULL,
    status TEXT DEFAULT 'draft', -- 'draft', 'testing', 'published', 'archived'
    plays_count INTEGER DEFAULT 0,
    is_featured INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (category_id) REFERENCES categories(id)
  );

  CREATE TABLE IF NOT EXISTS game_categories (
    game_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    PRIMARY KEY (game_id, category_id),
    FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
  );
`);

// Seed default categories if empty
const countQuery = db.prepare('SELECT COUNT(*) as count FROM categories');
const { count } = countQuery.get();

if (count === 0) {
  const insertCat = db.prepare('INSERT INTO categories (name, slug, icon, description) VALUES (?, ?, ?, ?)');
  const defaultCats = [
    ['Action', 'action', 'bi-lightning', 'Fast-paced action and combat games'],
    ['Racing', 'racing', 'bi-car-front', 'High speed car and motorcycle racing'],
    ['Puzzle', 'puzzle', 'bi-puzzle', 'Brain teasers, matching, and logic games'],
    ['Arcade', 'arcade', 'bi-joystick', 'Classic retro and casual arcade games'],
    ['Shooter', 'shooter', 'bi-crosshair', 'FPS, battle royale and target shooting'],
    ['Adventure', 'adventure', 'bi-compass', 'Exploration, story, and roleplay games']
  ];

  for (const cat of defaultCats) {
    insertCat.run(...cat);
  }
}

export default db;
