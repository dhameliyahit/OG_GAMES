import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from '../db/database.js';
import { recordGameIssue, recalculateGameHealth } from './issueService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const gamesTargetDir = path.resolve(__dirname, '../../../client/public/games');
const uploadsTargetDir = path.resolve(__dirname, '../../uploads');

const calcDirSizeKb = (dir) => {
  if (!fs.existsSync(dir)) return 0;
  let bytes = 0;
  const walk = (d) => {
    for (const item of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, item.name);
      if (item.isDirectory()) walk(full);
      else bytes += fs.statSync(full).size;
    }
  };
  walk(dir);
  return Math.max(1, Math.round(bytes / 1024));
};

/**
 * Automated Pre-Test Verification Pipeline:
 * Verifies entry reachability, iframe compatibility (X-Frame-Options/CSP), local assets,
 * and storage footprint BEFORE the admin spends time on final manual gameplay testing.
 */
export const runAutomatedVerification = async (gameId) => {
  const game = db.prepare('SELECT * FROM games WHERE id = ?').get(gameId);
  if (!game) {
    throw new Error('Game not found.');
  }

  const checks = [];
  let hasFailure = false;
  let hasWarning = false;
  let sizeKb = game.size_kb || 0;

  if (game.source_type === 'embed' && /^https?:\/\//i.test(game.game_path)) {
    sizeKb = 0; // External CDN uses 0 MB local disk storage
    checks.push({ name: 'Storage Footprint', passed: true, detail: '0 MB (External CDN Embed)' });

    try {
      const res = await fetch(game.game_path, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(7000),
      });

      if (!res.ok) {
        hasFailure = true;
        checks.push({ name: 'HTTP Reachability', passed: false, detail: `Returned HTTP ${res.status}` });
        recordGameIssue({
          gameId: game.id,
          slug: game.slug,
          source: 'upload_audit',
          severity: 'error',
          issue_type: 'embed_unreachable',
          message: `Embed URL returned HTTP ${res.status}`,
          asset_url: game.game_path,
          solution: 'Check that the external game URL is public and live, or switch to a ZIP package.',
          status: 'open',
        });
      } else {
        checks.push({ name: 'HTTP Reachability', passed: true, detail: `HTTP ${res.status} OK` });
      }

      const xfo = (res.headers.get('x-frame-options') || '').toUpperCase();
      const csp = (res.headers.get('content-security-policy') || '').toLowerCase();
      const cspBlocksFrame =
        csp.includes("frame-ancestors 'none'") ||
        (csp.includes('frame-ancestors') && !csp.includes('frame-ancestors *') && !csp.includes(res.url));

      if (xfo === 'DENY' || xfo === 'SAMEORIGIN' || cspBlocksFrame) {
        hasFailure = true;
        const reason = xfo ? `X-Frame-Options: ${xfo}` : 'CSP frame-ancestors restriction';
        checks.push({ name: 'Iframe Embedding Allowed', passed: false, detail: `Blocked (${reason})` });
        recordGameIssue({
          gameId: game.id,
          slug: game.slug,
          source: 'upload_audit',
          severity: 'error',
          issue_type: 'iframe_blocked',
          message: `External URL blocks iframe embedding (${reason})`,
          asset_url: game.game_path,
          solution: 'Use an official embed URL (like html5.gamemonetize.com or itch.io embed) or host a ZIP locally.',
          status: 'open',
        });
      } else {
        checks.push({ name: 'Iframe Embedding Allowed', passed: true, detail: 'No blocking iframe headers detected' });
      }
    } catch (err) {
      hasWarning = true;
      checks.push({ name: 'HTTP Reachability', passed: false, detail: `Network timeout/error: ${err.message}` });
    }
  } else {
    // Local ZIP package verification
    const relFromGames = (game.game_path || '').replace(/^\/games\//, '');
    const entryOnDisk = path.join(gamesTargetDir, relFromGames);
    const gameDir = path.join(gamesTargetDir, game.slug);

    sizeKb = calcDirSizeKb(gameDir);

    if (fs.existsSync(entryOnDisk) && fs.statSync(entryOnDisk).isFile()) {
      checks.push({ name: 'Entry HTML Valid', passed: true, detail: game.game_path });

      const html = fs.readFileSync(entryOnDisk, 'utf8');
      if (html.includes('OG_GAMES_AUTO_HEALER_GUARD')) {
        checks.push({ name: 'Auto-Healer & Error Telemetry Guard', passed: true, detail: 'Injected & active' });
      } else {
        hasWarning = true;
        checks.push({ name: 'Auto-Healer Guard', passed: false, detail: 'Guard missing — click Scan & Auto-Heal' });
      }

      const isStub = game.game_path.toLowerCase().includes('has been moved') || game.game_path.toLowerCase().includes('examples/jsm');
      if (isStub) {
        hasFailure = true;
        checks.push({ name: 'Entry Point Quality', passed: false, detail: 'Points to stub redirect HTML' });
      } else {
        checks.push({ name: 'Entry Point Quality', passed: true, detail: 'Playable entry HTML confirmed' });
      }
    } else {
      hasFailure = true;
      checks.push({ name: 'Entry HTML Valid', passed: false, detail: `Missing on disk: ${game.game_path}` });
      recordGameIssue({
        gameId: game.id,
        slug: game.slug,
        source: 'upload_audit',
        severity: 'error',
        issue_type: 'missing_entry',
        message: `Entry HTML file missing at ${game.game_path}`,
        asset_url: game.game_path,
        solution: 'Click "Scan & Auto-Heal" or update Game Entry Path in Edit Game.',
        status: 'open',
      });
    }

    // Storage footprint check (alert if > 30MB)
    const sizeMb = (sizeKb / 1024).toFixed(2);
    if (sizeKb > 30720) {
      hasWarning = true;
      checks.push({ name: 'Storage Efficiency', passed: false, detail: `${sizeMb} MB (Large package > 30MB)` });
    } else {
      checks.push({ name: 'Storage Efficiency', passed: true, detail: `${sizeKb < 1024 ? `${sizeKb} KB` : `${sizeMb} MB`} (Lightweight)` });
    }
  }

  // Thumbnail availability check
  if (game.thumbnail && game.thumbnail.startsWith('/uploads/')) {
    const thumbFile = path.join(uploadsTargetDir, game.thumbnail.replace('/uploads/', ''));
    if (!fs.existsSync(thumbFile)) {
      hasWarning = true;
      checks.push({ name: 'Cover Thumbnail', passed: false, detail: `Missing file: ${game.thumbnail}` });
    } else {
      checks.push({ name: 'Cover Thumbnail', passed: true, detail: 'Local thumbnail ready' });
    }
  } else if (game.thumbnail && /^https?:\/\//i.test(game.thumbnail)) {
    checks.push({ name: 'Cover Thumbnail', passed: true, detail: 'Remote thumbnail URL set' });
  } else {
    hasWarning = true;
    checks.push({ name: 'Cover Thumbnail', passed: false, detail: 'No cover thumbnail set' });
  }

  // Also check any open static/runtime issues
  const openCountRow = db
    .prepare("SELECT COUNT(*) as cnt FROM game_issues WHERE game_id = ? AND status = 'open'")
    .get(game.id);
  const openCount = openCountRow?.cnt || 0;
  if (openCount > 0) {
    hasFailure = true;
    checks.push({ name: 'Asset & Runtime Issues', passed: false, detail: `${openCount} open issue(s) need attention` });
  } else {
    checks.push({ name: 'Asset & Runtime Issues', passed: true, detail: '0 open issues' });
  }

  const verificationStatus = hasFailure ? 'failed' : hasWarning ? 'warning' : 'verified';
  const notesJson = JSON.stringify(checks);

  db.prepare(`
    UPDATE games
    SET verification_status = ?, verification_notes = ?, size_kb = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(verificationStatus, notesJson, sizeKb, game.id);

  recalculateGameHealth(game.id);

  return {
    verification_status: verificationStatus,
    checks,
    size_kb: sizeKb,
  };
};
