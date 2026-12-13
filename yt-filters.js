// Extracts YouTube-specific rules from uBlock Origin's filter lists (uAssets).
// Only data is extracted (JSON paths to prune, CSS selectors to hide) - no remote code is run.
const YT_SOURCES = [
  'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.txt',
  'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/quick-fixes.txt',
  'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/unbreak.txt',
  'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters-2025.txt',
  'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters-2026.txt'
];
const YT_HOST = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtubekids\.com)$/;
const PRUNE_SCRIPTLETS = new Set(['json-prune', 'json-prune-fetch-response', 'json-prune-xhr-response', 'set']);
const BAD_SEL = [':xpath(', ':has-text', ':matches-css', ':upward', ':remove', ':style', ':watch-attr', ':min-text', ':others', '-abp-', ':contains', ':matches-', ':if(', ':not(:'];

function splitArgs(s) {
  const out = []; let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === ',') { cur += ','; i++; }
    else if (s[i] === ',') { out.push(cur.trim()); cur = ''; }
    else cur += s[i];
  }
  out.push(cur.trim());
  return out;
}
const appliesToYoutube = doms => {
  const list = doms.split(',').map(d => d.trim()).filter(Boolean);
  return list.some(d => !d.startsWith('~') && YT_HOST.test(d));
};

function parseYoutubeRules(texts) {
  const prune = new Set(), selectors = new Set();
  for (const text of texts) {
    for (let line of text.split('\n')) {
      line = line.trim();
      if (!line || line[0] === '!') continue;
      const at = line.indexOf('##');
      if (at < 0 || line.includes('#@#')) continue;
      const doms = line.slice(0, at), body = line.slice(at + 2);
      if (!doms || !appliesToYoutube(doms)) continue;
      if (body.startsWith('+js(') && body.endsWith(')')) {
        const args = splitArgs(body.slice(4, -1));
        const name = args[0].replace(/^(ubo-|ubol-)/, '');
        if (!PRUNE_SCRIPTLETS.has(name) || !args[1]) continue;
        let paths;
        if (name === 'set') { // set, ytInitialPlayerResponse.adPlacements, undefined
          if (args[2] !== 'undefined' && args[2] !== 'false' && args[2] !== 'noopFunc') continue;
          paths = [args[1].replace(/^ytInitialPlayerResponse\./, '')];
        } else {
          paths = args[1].split(/\s+/).filter(p => p && !/^(important|legacyImportant)$/.test(p));
        }
        for (const p of paths) if (/^[\w\[\]\-.*]+$/.test(p) && !p.includes('..') && p.length < 160) prune.add(p);
      } else if (!body.startsWith('+') && !BAD_SEL.some(b => body.includes(b)) && !/[{}]/.test(body) && body.length < 400) {
        selectors.add(body);
      }
    }
  }
  return { prune: [...prune].sort(), selectors: [...selectors].sort() };
}
if (typeof module !== 'undefined') module.exports = { parseYoutubeRules, splitArgs };
