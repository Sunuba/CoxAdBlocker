// Adblock-syntax list parser shared by the service worker (and tests).
// Converts EasyList-style text into Chrome declarativeNetRequest rules + cosmetic selectors.
const DNR_TYPES = { script: 'script', image: 'image', stylesheet: 'stylesheet', object: 'object',
  xmlhttprequest: 'xmlhttprequest', subdocument: 'sub_frame', ping: 'ping', media: 'media',
  font: 'font', websocket: 'websocket', other: 'other', document: 'main_frame' };
const ALL_TYPES = ['script', 'image', 'stylesheet', 'object', 'xmlhttprequest', 'sub_frame', 'ping', 'media', 'font', 'websocket', 'other'];
const BAD_COSMETIC = [':-abp-', ':has-text', '[-ext-', 'script:inject', '+js(', ':xpath(', ':matches-css'];

function parseNetworkFilter(line) {
  let exc = false;
  if (line.startsWith('@@')) { exc = true; line = line.slice(2); }
  let pat = line, opts = '';
  const i = line.lastIndexOf('$');
  if (i >= 0) { pat = line.slice(0, i); opts = line.slice(i + 1); }
  if (!pat || (pat.length > 1 && pat.startsWith('/') && pat.endsWith('/'))) return null; // regex: skipped
  const inc = [], exl = [], dinc = [], dexl = [];
  let tp = null, matchCase = false;
  for (const o of opts.split(',').filter(Boolean)) {
    const neg = o.startsWith('~');
    const k = o.replace(/^~+/, '');
    if (k === 'third-party' || k === '3p') tp = neg ? 'firstParty' : 'thirdParty';
    else if (k === 'first-party' || k === '1p') tp = neg ? 'thirdParty' : 'firstParty';
    else if (k in DNR_TYPES) (neg ? exl : inc).push(DNR_TYPES[k]);
    else if (k === 'match-case') matchCase = true;
    else if (k === 'important') { /* no equivalent */ }
    else if (k === 'all') inc.push(...ALL_TYPES);
    else if (k.startsWith('domain=')) {
      for (const d of k.slice(7).split('|')) {
        if (!d) continue;
        if (d.startsWith('~')) dexl.push(d.slice(1)); else dinc.push(d);
      }
    } else return null; // unsupported option
  }
  if (!exc && inc.length === 1 && inc[0] === 'main_frame') return null;
  const cond = { urlFilter: pat };
  if (inc.length) cond.resourceTypes = [...new Set(inc)].sort();
  else if (exl.length) cond.excludedResourceTypes = [...new Set(exl)].sort();
  if (tp) cond.domainType = tp;
  if (dinc.length) cond.initiatorDomains = dinc;
  if (dexl.length) cond.excludedInitiatorDomains = dexl;
  if (matchCase) cond.isUrlFilterCaseSensitive = true;
  if (!/^[\x00-\x7f]*$/.test(pat) || /^[*|^]*$/.test(pat) || pat.length > 500) return null;
  if (pat.startsWith('||') && ['', '*', '^'].includes(pat.slice(2, 3))) return null;
  return { exc, cond };
}

// Stable string for a rule so bundled and downloaded rules can be compared.
function ruleKey(isAllow, cond) {
  const o = {};
  for (const k of Object.keys(cond).sort()) o[k] = cond[k];
  return (isAllow ? 'A' : 'B') + JSON.stringify(o);
}

function parseList(text) {
  const net = new Map(), exc = new Map(), generic = new Set(), dom = {};
  let version = '';
  for (let line of text.split('\n')) {
    line = line.trim();
    if (!line || line[0] === '[') continue;
    if (line[0] === '!') {
      const m = /^!\s*Version:\s*(\S+)/i.exec(line); if (m) version = m[1];
      continue;
    }
    if (line.includes('##') && !line.includes('#@#') && !line.includes('#?#') && !line.includes('#$#') && !line.startsWith('@@')) {
      const at = line.indexOf('##');
      const doms = line.slice(0, at), sel = line.slice(at + 2);
      if (!sel || sel.includes('{') || sel.includes('}') || BAD_COSMETIC.some(x => sel.includes(x))) continue;
      if (!doms || doms === '*') generic.add(sel);
      else {
        const inc = doms.split(',').filter(d => !d.startsWith('~'));
        if (!inc.length || inc.includes('*')) generic.add(sel);
        else for (const d of inc) (dom[d] ||= new Set()).add(sel);
      }
      continue;
    }
    if (/#[@?$%]?#/.test(line)) continue;
    const r = parseNetworkFilter(line);
    if (!r) continue;
    const key = ruleKey(r.exc, r.cond);
    (r.exc ? exc : net).set(key, r.cond);
  }
  return { version, net, exc, generic, dom };
}
if (typeof module !== 'undefined') module.exports = { parseList, ruleKey, parseNetworkFilter };
