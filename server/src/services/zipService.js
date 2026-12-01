import AdmZip from 'adm-zip';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getCachedSettings } from '../routes/settings.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Destination for games: client/public/games so they are accessible via /games/<slug>/...
const gamesTargetDir = path.resolve(__dirname, '../../../client/public/games');

// Recursively find files matching a predicate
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
  // 1. Silent audio fallback: prevents preloader freeze on 404/missing audio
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

  // 2. Disable ImpactJS / MarketJS audio preloader hang if audio is missing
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
    if (typeof url === 'string' && (/itch\.io/i.test(url) || /marketjs/i.test(url) || /doubleclick/i.test(url))) {
      return null;
    }
    return origOpen ? origOpen.apply(window, arguments) : null;
  };
})();
</script>
`;

// Sanitize & Auto-Heal game files
const autoHealGamePackage = (gameDir) => {
  // 1. Neutralize Itch.io hotlink script
  const htmlGameScripts = findFilesRecursively(gameDir, (name) => name.toLowerCase() === 'htmlgame.js');
  for (const scriptPath of htmlGameScripts) {
    fs.writeFileSync(scriptPath, '// Itch hotlink protection neutralized\n');
  }

  // 2. Scan and auto-heal all HTML files
  const htmlFiles = findFilesRecursively(gameDir, (name) => name.endsWith('.html') || name.endsWith('.htm'));
  for (const htmlFile of htmlFiles) {
    try {
      let content = fs.readFileSync(htmlFile, 'utf8');
      let modified = false;

      // Neutralize any Itch hotlink tags & redirects
      if (content.includes('htmlgame.js')) {
        content = content.replace(/<script[^>]*htmlgame\.js[^>]*><\/script>/gi, '');
        modified = true;
      }
      if (content.includes('embed-hotlink') || content.includes('html-callback')) {
        content = content.replace(/window\.location\s*=\s*['"]https?:\/\/itch\.io\/embed-hotlink[^'"]*['"]/gi, '/* neutralized itch redirect */');
        modified = true;
      }

      // Inject Auto-Healer Guard before </head> or <body>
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

  // Apply auto-healer when enabled in platform settings
  const settings = getCachedSettings();
  if (settings.auto_healer_enabled !== 'false') {
    autoHealGamePackage(outputDir);
  }

  let relativeGamePath = `/games/${gameSlug}/index.html`;
  const rootIndexPath = path.join(outputDir, 'index.html');

  // Check if root index.html is an HTTrack mirror index wrapper
  if (fs.existsSync(rootIndexPath)) {
    const rootHtml = fs.readFileSync(rootIndexPath, 'utf8');
    if (rootHtml.includes('HTTrack Website Copier') || rootHtml.includes('hts-cache')) {
      const refreshMatch = rootHtml.match(/CONTENT=["'][^"']*URL=([^"']+)["']/i);
      if (refreshMatch && refreshMatch[1]) {
        const targetRel = refreshMatch[1].replace(/\\/g, '/');
        const targetFullPath = path.join(outputDir, targetRel);
        if (fs.existsSync(targetFullPath)) {
          relativeGamePath = `/games/${gameSlug}/${targetRel}`;
        }
      }
    }
  }

  // If index.html is missing at root, locate real entry point in subfolders
  if (!fs.existsSync(rootIndexPath)) {
    const allHtml = findFilesRecursively(outputDir, (name) => name.toLowerCase() === 'index.html' || name.toLowerCase().endsWith('.html'));
    // Filter out httrack files if any
    const validHtml = allHtml.filter(p => !p.includes('hts-cache') && !p.includes('backblue.gif'));
    if (validHtml.length > 0) {
      const foundPath = validHtml[0];
      const relToOutput = path.relative(outputDir, foundPath).replace(/\\/g, '/');
      relativeGamePath = `/games/${gameSlug}/${relToOutput}`;
    } else {
      fs.rmSync(outputDir, { recursive: true, force: true });
      throw new Error('Invalid game package: No HTML game entry point found in the uploaded zip file.');
    }
  }

  return relativeGamePath;
};
