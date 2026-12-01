import db from '../db/database.js';

/**
 * Derive an actionable fix suggestion based on error type, message, or asset URL
 */
export const suggestSolution = ({ issue_type = '', message = '', asset_url = '' }) => {
  const combined = `${issue_type} ${message} ${asset_url}`.toLowerCase();

  if (issue_type === 'audio_404' || /\.(mp3|ogg|wav|m4a)(\?|$)/i.test(combined)) {
    return 'Missing audio file detected. The built-in Auto-Healer already injected a silent audio fallback so the game will not freeze; you can also include audio files (+*.mp3 +*.ogg) in your ZIP.';
  }
  if (combined.includes('htmlgame.js') || combined.includes('embed-hotlink')) {
    return 'Itch.io hotlink protection was detected and neutralized automatically by the Auto-Healer.';
  }
  if (combined.includes('lensflare') || combined.includes('has been moved') || combined.includes('examples/jsm')) {
    return 'Broken HTTrack stub HTML detected. Click "Scan & Auto-Heal" or set Game Entry Path in Edit Game to the real index*.html.';
  }
  if (/\.(wasm|data|unityweb|pck)(\?|$)/i.test(combined)) {
    return 'Game engine binary asset (.wasm / .data / .pck) failed to load. Check that your ZIP contains the Build/ folder and verify relative paths match the entry HTML.';
  }
  if (/\.(js|mjs|css)(\?|$)/i.test(combined) || issue_type === 'missing_asset') {
    return 'Required local asset is missing from the extracted folder. Verify the ZIP includes all subfolders (assets/, js/, css/, images/) alongside index.html.';
  }
  if (combined.includes('cors') || combined.includes('access-control-allow-origin')) {
    return 'External CDN blocked by CORS policy. Mirror external assets locally inside the ZIP package or switch to HTTPS local paths.';
  }
  if (combined.includes('is not defined') || combined.includes('cannot read propert') || combined.includes('undefined')) {
    return 'JavaScript runtime error — usually caused by a missing dependency script failing to load earlier, or an outdated relative script path.';
  }
  if (combined.includes('webgl') || combined.includes('context')) {
    return 'WebGL rendering error. Ensure the browser supports hardware acceleration and all shader/texture assets are present in the ZIP.';
  }
  return 'Test the game inside Admin ("Play / Test"), inspect missing asset paths or run "Scan & Auto-Heal" to resolve entry point and script issues.';
};

/**
 * Recompute overall health status for a game based on its tracked issues
 */
export const recalculateGameHealth = (gameId) => {
  const counts = db.prepare(`
    SELECT
      SUM(CASE WHEN status = 'open' AND severity = 'error' THEN 1 ELSE 0 END) as open_errors,
      SUM(CASE WHEN status = 'open' AND severity = 'warning' THEN 1 ELSE 0 END) as open_warnings,
      SUM(CASE WHEN status = 'auto_fixed' THEN 1 ELSE 0 END) as auto_fixed
    FROM game_issues
    WHERE game_id = ?
  `).get(gameId);

  let nextHealth = 'healthy';
  if ((counts?.open_errors || 0) > 0 || (counts?.open_warnings || 0) > 0) {
    nextHealth = 'needs_fix';
  } else if ((counts?.auto_fixed || 0) > 0) {
    nextHealth = 'healed';
  }

  db.prepare('UPDATE games SET health_status = ? WHERE id = ?').run(nextHealth, gameId);
  return nextHealth;
};

/**
 * Clear previous static audit / healer records before re-running scan on a game
 */
export const clearAuditIssuesForGame = (gameId) => {
  db.prepare("DELETE FROM game_issues WHERE game_id = ? AND source IN ('upload_audit', 'auto_healer')").run(gameId);
};

/**
 * Record or deduplicate an issue in SQLite and recalculate the game's health status
 */
export const recordGameIssue = ({
  gameId,
  slug,
  source = 'runtime',
  severity = 'error',
  issue_type = 'runtime_error',
  message = 'Unknown error',
  asset_url = '',
  solution = '',
  status = 'open',
}) => {
  if (!gameId || !slug) return null;

  const cleanMsg = String(message || 'Unknown error').slice(0, 500);
  const cleanAsset = String(asset_url || '').slice(0, 500);
  const finalSolution = solution || suggestSolution({ issue_type, message: cleanMsg, asset_url: cleanAsset });

  const existing = db.prepare(`
    SELECT id, status FROM game_issues
    WHERE game_id = ? AND issue_type = ? AND message = ? AND asset_url = ?
  `).get(gameId, issue_type, cleanMsg, cleanAsset);

  if (existing) {
    db.prepare(`
      UPDATE game_issues
      SET
        occurrences = occurrences + 1,
        last_seen_at = CURRENT_TIMESTAMP,
        severity = ?,
        solution = ?,
        status = CASE WHEN status = 'resolved' AND ? = 'open' THEN 'open' ELSE status END
      WHERE id = ?
    `).run(severity, finalSolution, status, existing.id);
    recalculateGameHealth(gameId);
    return existing.id;
  }

  const res = db.prepare(`
    INSERT INTO game_issues (game_id, slug, source, severity, issue_type, message, asset_url, solution, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(gameId, slug, source, severity, issue_type, cleanMsg, cleanAsset, finalSolution, status);

  recalculateGameHealth(gameId);
  return Number(res.lastInsertRowid);
};
