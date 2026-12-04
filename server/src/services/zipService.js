import AdmZip from 'adm-zip';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getCachedSettings } from '../routes/settings.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Destination for games: client/public/games so they are accessible via /games/<slug>/...
const gamesTargetDir = path.resolve(__dirname, '../../../client/public/games');

const findFilesRecursively = (dir, predicate) => {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir, { withFileTypes: true });
  for (const item of list) {
    const fullPath = path.join(dir, item.name);
    if (item.isDirectory()) {
      results = results.concat(findFilesRecursively(fullPath, predicate));
    } else if (predicate(item.name, fullPath)) {
      results.push(fullPath);
    }
  }
  return results;
};

// Auto-Healer + Runtime Telemetry Guard V3:
// 1. Silent audio fallback on 404/missing audio
// 2. Neutralizes ImpactJS / MarketJS audio preloader hangs
// 3. Blocks hotlink redirects / unwanted popups
// 4. Blocks microphone/camera prompts + honors parent Mute toggle (postMessage)
// 5. Reports runtime errors & missing assets cleanly to /api/games/:slug/issues
const AUTO_HEALER_GUARD = `
<!-- OG_GAMES_AUTO_HEALER_GUARD_V3 -->
<script type="text/javascript">
(function() {
  var reported = {};
  var masterMuted = false;
  var trackedMedia = [];
  var activeGainNodes = [];
  var pathParts = window.location.pathname.split('/');
  var gIdx = pathParts.indexOf('games');
  var gameSlug = (gIdx !== -1 && pathParts[gIdx + 1]) ? pathParts[gIdx + 1] : '';

  function applyMasterMute(muted) {
    masterMuted = Boolean(muted);
    try {
      document.querySelectorAll('audio, video').forEach(function(el) {
        el.muted = masterMuted;
      });
      trackedMedia.forEach(function(el) {
        try { el.muted = masterMuted; } catch(e) {}
      });
      activeGainNodes.forEach(function(entry) {
        try {
          if (masterMuted) {
            entry.prev = entry.node.gain.value;
            entry.node.gain.value = 0;
          } else if (typeof entry.prev === 'number') {
            entry.node.gain.value = entry.prev;
          }
        } catch(e) {}
      });
    } catch (e) {}
  }

  window.addEventListener('message', function(ev) {
    if (ev && ev.data && ev.data.type === 'toggle-sound') {
      applyMasterMute(Boolean(ev.data.muted));
    }
  });
  window.addEventListener('pagehide', function() { applyMasterMute(true); });

  // Block intrusive microphone / camera requests inside games
  try {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia = function() {
        return Promise.reject(new DOMException('Microphone and camera are disabled', 'NotAllowedError'));
      };
    }
    if (navigator.getUserMedia) {
      navigator.getUserMedia = function(_, __, errCb) {
        if (typeof errCb === 'function') errCb(new Error('Microphone disabled'));
      };
    }
    if (navigator.webkitGetUserMedia) {
      navigator.webkitGetUserMedia = function(_, __, errCb) {
        if (typeof errCb === 'function') errCb(new Error('Microphone disabled'));
      };
    }
  } catch (e) {}

  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC && AC.prototype && AC.prototype.createGain) {
      var origCreateGain = AC.prototype.createGain;
      AC.prototype.createGain = function() {
        var gainNode = origCreateGain.apply(this, arguments);
        activeGainNodes.push({ node: gainNode, prev: 1 });
        if (masterMuted) {
          try { gainNode.gain.value = 0; } catch(e) {}
        }
        return gainNode;
      };
    }
  } catch (e) {}

  function sendTelemetry(payload) {
    if (!gameSlug) return;
    var key = (payload.issue_type || '') + '|' + (payload.message || '') + '|' + (payload.asset_url || '');
    if (reported[key]) return;
    reported[key] = true;
    try {
      var endpoint = window.location.origin + '/api/games/' + encodeURIComponent(gameSlug) + '/issues';
      var body = JSON.stringify(payload);
      if (navigator.sendBeacon) {
        navigator.sendBeacon(endpoint, new Blob([body], { type: 'application/json' }));
      } else if (window.fetch) {
        window.fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function(){});
      }
    } catch (e) {}
  }

  // 1. Silent audio fallback: prevents preloader freeze on 404/missing audio
  var silentDataUri = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
  var OrigAudio = window.Audio;
  if (OrigAudio) {
    window.Audio = function(src) {
      var a = new OrigAudio();
      trackedMedia.push(a);
      if (masterMuted) a.muted = true;
      a.addEventListener('error', function() {
        try {
          sendTelemetry({
            source: 'auto_healer',
            severity: 'fixed',
            status: 'auto_fixed',
            issue_type: 'audio_404',
            message: 'Missing audio file bypassed with silent fallback',
            asset_url: src || ''
          });
          a.src = silentDataUri;
          var evt = document.createEvent('Event');
          evt.initEvent('canplaythrough', true, true);
          a.dispatchEvent(evt);
        } catch(e) {}
      });
      if (src) a.src = src;
      return a;
    };
    window.Audio.prototype = OrigAudio.prototype;
  }

  // 2. ImpactJS / MarketJS sound guard
  window.addEventListener('DOMContentLoaded', function() {
    if (window.ig && window.ig.Sound) {
      var origInit = window.ig.Sound.prototype.init;
      window.ig.Sound.prototype.init = function(path) {
        try {
          return origInit.apply(this, arguments);
        } catch(e) {
          this.failed = true;
          this.loaded = true;
        }
      };
    }
  });

  // 3. Block intrusive external redirects & forced popups
  var origOpen = window.open;
  window.open = function(url) {
    if (typeof url === 'string' && (/itch\\.io/i.test(url) || /marketjs/i.test(url) || /doubleclick/i.test(url))) {
      return null;
    }
    return origOpen ? origOpen.apply(window, arguments) : null;
  };

  // 4. Runtime resource 404 & JS error telemetry
  window.addEventListener('error', function(e) {
    try {
      var tgt = e.target;
      if (tgt && tgt !== window && (tgt.src || tgt.href)) {
        var asset = tgt.src || tgt.href || '';
        if (asset.indexOf('/api/') !== -1) return;
        sendTelemetry({
          source: 'runtime',
          severity: 'error',
          status: 'open',
          issue_type: 'missing_asset',
          message: 'Failed to load ' + (tgt.tagName || 'ASSET').toLowerCase() + ' asset',
          asset_url: asset
        });
      } else if (e.message) {
        sendTelemetry({
          source: 'runtime',
          severity: 'error',
          status: 'open',
          issue_type: 'js_error',
          message: e.message + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''),
          asset_url: e.filename || ''
        });
      }
    } catch (err) {}
  }, true);

  window.addEventListener('unhandledrejection', function(e) {
    try {
      var reason = e.reason ? (e.reason.message || String(e.reason)) : 'Unhandled promise rejection';
      sendTelemetry({
        source: 'runtime',
        severity: 'error',
        status: 'open',
        issue_type: 'promise_rejection',
        message: reason,
        asset_url: ''
      });
    } catch (err) {}
  });
})();
</script>
<!-- /OG_GAMES_AUTO_HEALER_GUARD_V3 -->
`;

const stripOldGuards = (content) => {
  return content
    .replace(/<!-- OG_GAMES_AUTO_HEALER_GUARD -->[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<!-- OG_GAMES_AUTO_HEALER_GUARD_V2 -->[\s\S]*?<!-- \/OG_GAMES_AUTO_HEALER_GUARD_V2 -->\s*/gi, '')
    .replace(/<!-- OG_GAMES_AUTO_HEALER_GUARD_V3 -->[\s\S]*?<!-- \/OG_GAMES_AUTO_HEALER_GUARD_V3 -->\s*/gi, '');
};

const autoHealGamePackage = (gameDir, injectGuard = true) => {
  const findings = [];

  // 1. Neutralize Itch.io hotlink guard scripts
  const htmlGameScripts = findFilesRecursively(gameDir, (name) => name.toLowerCase() === 'htmlgame.js');
  for (const scriptPath of htmlGameScripts) {
    const content = fs.existsSync(scriptPath) ? fs.readFileSync(scriptPath, 'utf8') : '';
    if (!content.includes('Itch hotlink protection neutralized')) {
      fs.writeFileSync(scriptPath, '// Itch hotlink protection neutralized\n');
    }
    findings.push({
      source: 'auto_healer',
      severity: 'fixed',
      status: 'auto_fixed',
      issue_type: 'hotlink_blocked',
      message: 'Neutralized Itch.io htmlgame.js hotlink protection script',
      asset_url: path.relative(gameDir, scriptPath).replace(/\\/g, '/'),
      solution: 'Automatically replaced htmlgame.js so the game runs on your own domain without hotlink blocks.',
    });
  }

  // 2. Scan and auto-heal all HTML files
  const htmlFiles = findFilesRecursively(gameDir, (name) => name.endsWith('.html') || name.endsWith('.htm'));
  for (const htmlFile of htmlFiles) {
    try {
      let content = stripOldGuards(fs.readFileSync(htmlFile, 'utf8'));
      let modified = false;

      if (content.includes('htmlgame.js')) {
        content = content.replace(/<script[^>]*htmlgame\.js[^>]*><\/script>/gi, '');
        modified = true;
      }
      if (content.includes('embed-hotlink') || content.includes('html-callback')) {
        content = content.replace(/window\.location\s*=\s*['"]https?:\/\/itch\.io\/embed-hotlink[^'"]*['"]/gi, '/* neutralized itch redirect */');
        modified = true;
        findings.push({
          source: 'auto_healer',
          severity: 'fixed',
          status: 'auto_fixed',
          issue_type: 'hotlink_blocked',
          message: 'Removed inline Itch.io embed-hotlink window redirect',
          asset_url: path.relative(gameDir, htmlFile).replace(/\\/g, '/'),
          solution: 'Inline redirect script stripped automatically by Auto-Healer.',
        });
      }

      if (injectGuard) {
        if (content.includes('</head>')) {
          content = content.replace('</head>', AUTO_HEALER_GUARD + '\n</head>');
          modified = true;
        } else if (content.includes('<body')) {
          content = content.replace('<body', AUTO_HEALER_GUARD + '\n<body');
          modified = true;
        }
      }

      if (modified) {
        fs.writeFileSync(htmlFile, content, 'utf8');
      }
    } catch (e) {
      findings.push({
        source: 'upload_audit',
        severity: 'warning',
        status: 'open',
        issue_type: 'html_parse_error',
        message: `Could not process HTML file: ${e.message}`,
        asset_url: path.relative(gameDir, htmlFile).replace(/\\/g, '/'),
        solution: 'Verify the HTML file encoding (UTF-8) and file permissions.',
      });
    }
  }

  return findings;
};

/**
 * Early Static Audit: verifies local script/css/img references in the entry HTML actually exist on disk
 */
const auditEntryHtmlAssets = (gameDir, relEntry) => {
  const findings = [];
  const entryFullPath = path.join(gameDir, relEntry);
  if (!fs.existsSync(entryFullPath)) return findings;

  const entryDir = path.dirname(entryFullPath);
  const html = fs.readFileSync(entryFullPath, 'utf8');
  const attrRegex = /<(?:script|link|img)\b[^>]*(?:src|href)=["']([^"'#?]+)(?:[?#][^"']*)?["'][^>]*>/gi;

  const seen = new Set();
  let match;
  while ((match = attrRegex.exec(html)) !== null) {
    const rawRef = match[1].trim();
    if (
      !rawRef ||
      /^(https?:|\/\/|data:|blob:|mailto:|javascript:)/i.test(rawRef) ||
      rawRef.includes('{{') ||
      rawRef.includes('htmlgame.js')
    ) {
      continue;
    }

    let decodedRef = rawRef;
    try { decodedRef = decodeURIComponent(rawRef); } catch {}
    if (seen.has(decodedRef)) continue;
    seen.add(decodedRef);

    const candidatePath = rawRef.startsWith('/')
      ? path.join(gameDir, decodedRef.replace(/^\/+/, ''))
      : path.resolve(entryDir, decodedRef);

    // Ensure candidate stays inside gameDir before checking
    if (!candidatePath.startsWith(gameDir)) continue;

    if (!fs.existsSync(candidatePath)) {
      findings.push({
        source: 'upload_audit',
        severity: 'error',
        status: 'open',
        issue_type: 'missing_asset',
        message: `Missing local file referenced in ${path.basename(relEntry)}: "${rawRef}"`,
        asset_url: rawRef,
        solution: `Ensure "${rawRef}" exists relative to "${relEntry}" inside your game ZIP, or adjust Game Entry Path in Edit Game.`,
      });
    }
  }

  return findings;
};

const resolveGameEntryRelativePath = (outputDir) => {
  const allHtml = findFilesRecursively(outputDir, (name) => {
    const lower = name.toLowerCase();
    return lower.endsWith('.html') || lower.endsWith('.htm');
  }).filter((p) => {
    const norm = p.replace(/\\/g, '/').toLowerCase();
    return !norm.includes('/hts-cache/') && !norm.includes('/__macosx/');
  });

  if (allHtml.length === 0) {
    throw new Error('Invalid game package: No HTML game entry point found in the uploaded zip file.');
  }

  // 1. Check shallow index.html files for HTTrack Website Copier meta-refresh redirect
  const shallowIndexes = allHtml
    .filter((p) => path.basename(p).toLowerCase() === 'index.html')
    .sort((a, b) => a.length - b.length);

  for (const idxPath of shallowIndexes) {
    try {
      const content = fs.readFileSync(idxPath, 'utf8');
      if (content.includes('HTTrack Website Copier') || content.includes('Mirrored by HTTrack') || content.includes('URL=')) {
        const refreshMatch = content.match(/CONTENT=["'][^"']*URL=([^"']+)["']/i);
        if (refreshMatch && refreshMatch[1]) {
          let targetRel = refreshMatch[1].split(/[?#]/)[0].replace(/\\/g, '/').trim();
          try { targetRel = decodeURIComponent(targetRel); } catch {}
          const resolvedTarget = path.resolve(path.dirname(idxPath), targetRel);
          if (fs.existsSync(resolvedTarget) && fs.statSync(resolvedTarget).isFile()) {
            return path.relative(outputDir, resolvedTarget).replace(/\\/g, '/');
          }
        }
      }
    } catch {}
  }

  // 2. Rank remaining HTML candidates
  let bestPath = allHtml[0];
  let bestScore = -Infinity;

  for (const candidate of allHtml) {
    const rel = path.relative(outputDir, candidate).replace(/\\/g, '/');
    const lowerRel = rel.toLowerCase();
    const fileName = path.basename(candidate).toLowerCase();
    const depth = rel.split('/').length - 1;

    let score = 0;
    if (fileName === 'index.html') score += 1000;
    else if (fileName.startsWith('index')) score += 600;
    else if (fileName === 'game.html' || fileName === 'play.html') score += 450;

    if (lowerRel.includes('has been moved') || lowerRel.includes('/examples/jsm/') || lowerRel.includes('404')) {
      score -= 2000;
    }

    try {
      const stat = fs.statSync(candidate);
      if (stat.size > 2048) score += 150;
      const snippet = fs.readFileSync(candidate, 'utf8').slice(0, 6000).toLowerCase();
      if (snippet.includes('httrack website copier') && snippet.includes('http-equiv="refresh"')) {
        score -= 400;
      }
      if (snippet.includes('<canvas') || snippet.includes('three') || snippet.includes('unity') || snippet.includes('phaser')) {
        score += 250;
      }
    } catch {}

    score -= depth * 25;

    if (score > bestScore) {
      bestScore = score;
      bestPath = candidate;
    }
  }

  return path.relative(outputDir, bestPath).replace(/\\/g, '/');
};

const getDirectorySizeKb = (dir) => {
  if (!fs.existsSync(dir)) return 0;
  let totalBytes = 0;
  const walk = (d) => {
    for (const item of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, item.name);
      if (item.isDirectory()) walk(full);
      else totalBytes += fs.statSync(full).size;
    }
  };
  walk(dir);
  return Math.max(1, Math.round(totalBytes / 1024));
};

/**
 * Strip HTTrack/macOS/source-map bloat to minimize disk storage automatically
 */
const pruneBloatAndMeasureKb = (outputDir) => {
  const bloatDirNames = new Set(['hts-cache', '__macosx', '.git']);
  const bloatFileNames = new Set(['hts-log.txt', 'backblue.gif', 'fade.gif', '.ds_store', 'thumbs.db']);

  const walkClean = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      const lower = item.name.toLowerCase();
      if (item.isDirectory()) {
        if (bloatDirNames.has(lower) || lower.includes('has been moved')) {
          fs.rmSync(full, { recursive: true, force: true });
        } else {
          walkClean(full);
        }
      } else if (bloatFileNames.has(lower) || lower.endsWith('.map')) {
        try { fs.unlinkSync(full); } catch {}
      }
    }
  };

  walkClean(outputDir);
  return getDirectorySizeKb(outputDir);
};

export const processGameZip = async (zipBuffer, gameSlug) => {
  if (!fs.existsSync(gamesTargetDir)) {
    fs.mkdirSync(gamesTargetDir, { recursive: true });
  }

  const outputDir = path.join(gamesTargetDir, gameSlug);
  if (fs.existsSync(outputDir)) {
    fs.rmSync(outputDir, { recursive: true, force: true });
  }
  fs.mkdirSync(outputDir, { recursive: true });

  const zip = new AdmZip(zipBuffer);
  zip.extractAllTo(outputDir, true);

  const settings = getCachedSettings();
  const autoHealEnabled = settings.auto_healer_enabled !== 'false';
  const findings = autoHealGamePackage(outputDir, autoHealEnabled);

  try {
    const relEntry = resolveGameEntryRelativePath(outputDir);
    const sizeKb = pruneBloatAndMeasureKb(outputDir);
    const auditFindings = auditEntryHtmlAssets(outputDir, relEntry);
    return {
      gamePath: `/games/${gameSlug}/${relEntry}`,
      findings: [...findings, ...auditFindings],
      sizeKb,
    };
  } catch (err) {
    fs.rmSync(outputDir, { recursive: true, force: true });
    throw err;
  }
};

/**
 * Re-scan & Auto-Heal an already extracted game directory on disk
 */
export const healAndAuditExistingGame = (gameSlug) => {
  const outputDir = path.join(gamesTargetDir, gameSlug);
  if (!fs.existsSync(outputDir)) {
    return {
      gamePath: null,
      sizeKb: 0,
      findings: [
        {
          source: 'upload_audit',
          severity: 'error',
          status: 'open',
          issue_type: 'missing_directory',
          message: `Extracted game directory missing on disk: /games/${gameSlug}`,
          asset_url: `/games/${gameSlug}`,
          solution: 'Re-upload the game ZIP package to restore its files on disk.',
        },
      ],
    };
  }

  const findings = autoHealGamePackage(outputDir, true);
  const relEntry = resolveGameEntryRelativePath(outputDir);
  const sizeKb = pruneBloatAndMeasureKb(outputDir);
  const auditFindings = auditEntryHtmlAssets(outputDir, relEntry);

  return {
    gamePath: `/games/${gameSlug}/${relEntry}`,
    findings: [...findings, ...auditFindings],
    sizeKb,
  };
};
