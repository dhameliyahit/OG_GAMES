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

// Auto-Healer script to inject into game HTML:
// 1. Prevents black screen / preloader hangs if audio files (mp3/ogg) were missed during scraping
// 2. Neutralizes domain locks, hotlink redirects, and intrusive window.open popups
const AUTO_HEALER_GUARD = `
<!-- OG_GAMES_AUTO_HEALER_GUARD -->
<script type="text/javascript">
(function() {
  var silentDataUri = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
  var OrigAudio = window.Audio;
  if (OrigAudio) {
    window.Audio = function(src) {
      var a = new OrigAudio();
      a.addEventListener('error', function() {
        try {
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

  var origOpen = window.open;
  window.open = function(url) {
    if (typeof url === 'string' && (/itch\\.io/i.test(url) || /marketjs/i.test(url) || /doubleclick/i.test(url))) {
      return null;
    }
    return origOpen ? origOpen.apply(window, arguments) : null;
  };
})();
</script>
`;

const autoHealGamePackage = (gameDir) => {
  const htmlGameScripts = findFilesRecursively(gameDir, (name) => name.toLowerCase() === 'htmlgame.js');
  for (const scriptPath of htmlGameScripts) {
    fs.writeFileSync(scriptPath, '// Itch hotlink protection neutralized\n');
  }

  const htmlFiles = findFilesRecursively(gameDir, (name) => name.endsWith('.html') || name.endsWith('.htm'));
  for (const htmlFile of htmlFiles) {
    try {
      let content = fs.readFileSync(htmlFile, 'utf8');
      let modified = false;

      if (content.includes('htmlgame.js')) {
        content = content.replace(/<script[^>]*htmlgame\.js[^>]*><\/script>/gi, '');
        modified = true;
      }
      if (content.includes('embed-hotlink') || content.includes('html-callback')) {
        content = content.replace(/window\.location\s*=\s*['"]https?:\/\/itch\.io\/embed-hotlink[^'"]*['"]/gi, '/* neutralized itch redirect */');
        modified = true;
      }

      if (!content.includes('OG_GAMES_AUTO_HEALER_GUARD')) {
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
      console.warn('Could not auto-heal file:', htmlFile, e.message);
    }
  }
};

/**
 * Resolve the true playable HTML entry point inside extracted directory.
 * Handles HTTrack meta-refresh wrappers (root or nested), avoids Three.js moved-file stubs,
 * and ranks candidates by filename/depth/content.
 */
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

  // 1. Check any shallow index.html for HTTrack Website Copier meta-refresh redirect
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

  // 2. Rank all remaining HTML candidates (prefer index*, real game markup, shallow depth; reject moved/error stubs)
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
        score -= 400; // Prefer actual target page over wrapper if wrapper wasn't followed above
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
  if (settings.auto_healer_enabled !== 'false') {
    autoHealGamePackage(outputDir);
  }

  try {
    const relEntry = resolveGameEntryRelativePath(outputDir);
    return `/games/${gameSlug}/${relEntry}`;
  } catch (err) {
    fs.rmSync(outputDir, { recursive: true, force: true });
    throw err;
  }
};
