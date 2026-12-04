import db from '../src/db/database.js';
import { healAndAuditExistingGame } from '../src/services/zipService.js';
import { runAutomatedVerification } from '../src/services/verifyService.js';
import { recalculateGameHealth } from '../src/services/issueService.js';
import { matchCategoriesForGame } from '../src/services/categoryMatcher.js';

const MIN_LIKES = 2000;

const main = async () => {
  const games = db.prepare('SELECT * FROM games ORDER BY id ASC').all();
  const dbCategories = db.prepare('SELECT * FROM categories ORDER BY name ASC').all();

  if (games.length === 0) {
    console.log('No games found in database. Import or upload games first, then run npm run boost:games.');
    return;
  }

  let boostedCount = 0;
  let linkedCategoriesCount = 0;
  let healedZipsCount = 0;

  const updateEngagementStmt = db.prepare(`
    UPDATE games
    SET likes_count = ?, plays_count = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);
  const insertCatStmt = db.prepare('INSERT OR IGNORE INTO game_categories (game_id, category_id) VALUES (?, ?)');
  const updatePrimaryCatStmt = db.prepare('UPDATE games SET category_id = ? WHERE id = ?');

  for (const game of games) {
    // 1. Boost likes to 2,000+ (with organic variance) and keep plays proportional (>= 2x likes)
    const currentLikes = Number(game.likes_count || 0);
    const currentPlays = Number(game.plays_count || 0);

    const nextLikes = currentLikes >= MIN_LIKES
      ? currentLikes
      : MIN_LIKES + Math.floor(150 + Math.random() * 1750);

    const minPlaysForLikes = nextLikes * 2 + Math.floor(400 + Math.random() * 2400);
    const nextPlays = Math.max(currentPlays, minPlaysForLikes);

    if (nextLikes !== currentLikes || nextPlays !== currentPlays) {
      updateEngagementStmt.run(nextLikes, nextPlays, game.id);
      boostedCount += 1;
    }

    // 2. Ensure at least one matched category is linked in game_categories
    const existingLinks = db.prepare('SELECT COUNT(*) as cnt FROM game_categories WHERE game_id = ?').get(game.id)?.cnt || 0;
    if (existingLinks === 0) {
      const matched = matchCategoriesForGame({
        title: game.title,
        description: game.description,
        tags: game.tags,
      }, dbCategories);
      if (matched.matchedIds.length > 0) {
        for (const catId of matched.matchedIds) {
          insertCatStmt.run(game.id, catId);
        }
        updatePrimaryCatStmt.run(matched.matchedIds[0], game.id);
        linkedCategoriesCount += 1;
      }
    }

    // 3. Re-heal local ZIP games (upgrading to V3 Guard with mic-off + audio mute support) & verify health
    if (game.source_type !== 'embed') {
      const healRes = healAndAuditExistingGame(game.slug);
      if (healRes.gamePath) {
        healedZipsCount += 1;
      }
    }

    await runAutomatedVerification(game.id);
    const health = recalculateGameHealth(game.id);
    console.log(`✓ [${game.id}] ${game.title} | Likes: ${currentLikes} -> ${nextLikes} | Plays: ${currentPlays} -> ${nextPlays} | Health: ${health}`);
  }

  console.log('\n=== OG Games Maintenance Complete ===');
  console.log(`Total processed : ${games.length}`);
  console.log(`Engagement 2k+  : ${boostedCount} boosted`);
  console.log(`Categories fixed: ${linkedCategoriesCount}`);
  console.log(`ZIPs upgraded V3: ${healedZipsCount}`);
};

main().catch((err) => {
  console.error('Boost script failed:', err);
  process.exit(1);
});
