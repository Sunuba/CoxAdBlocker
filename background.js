// CoxAdBlocker service worker: rulesets, cosmetic injection, counters, automatic list updates.
importScripts('filters.js', 'yt-filters.js');

const MAIN = ['ads', 'easylist_core'];
// Beyond Chrome's guaranteed rule quota: enabled one by one, best effort.
const EXTRA = ['easylist_more', 'easyprivacy'];
// Small category rulesets that follow the "Distractions" switches in Settings.
const CATS = { cookies: { setting: 'cookies', ruleset: 'cookies', css: 'cookies.css', dom: 'cookies-domains.json' },
               annoy:   { setting: 'popups',  ruleset: 'annoy',   css: 'annoy.css',   dom: 'annoy-domains.json' },
               ads:     { setting: null,      ruleset: null,      css: 'generic.css', dom: 'cosmetic-domains.json' } };
const BUNDLED = ['easylist_core', 'easylist_more', 'easyprivacy', 'cookies', 'annoy'];
const UBO = 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/';
const LISTS = [
  { id: 'easylist', cat: 'ads', url: 'https://easylist.to/easylist/easylist.txt' },
  { id: 'easyprivacy', cat: 'ads', url: 'https://easylist.to/easylist/easyprivacy.txt' },
  { id: 'cookies', cat: 'cookies', url: UBO + 'annoyances-cookies.txt' },
  { id: 'annoy', cat: 'annoy', url: UBO + 'annoyances-others.txt' }
];
const UPDATE_EVERY_MIN = 12 * 60;
const DYNAMIC_LIST_MAX_ID = 99999; // ids below this belong to downloaded rules; pause rules use 100000+
const DYN_BASE = { ads: 1, cookies: 30001, annoy: 60001 }; // dynamic rule id ranges per category
const DYN_CAP = { ads: 12000, cookies: 5000, annoy: 5000 };
const SETTING_DEFAULTS = { enabled: true, cookies: true, popups: true, autoplay: true };

async function setRulesets(on) {
  const dnr = chrome.declarativeNetRequest;
  const all = [...MAIN, ...EXTRA, CATS.cookies.ruleset, CATS.annoy.ruleset];
  if (!on) return dnr.updateEnabledRulesets({ disableRulesetIds: all });
  const s = await chrome.storage.local.get(SETTING_DEFAULTS);
  const enable = [...MAIN], disable = [];
  for (const c of ['cookies', 'annoy']) (s[CATS[c].setting] ? enable : disable).push(CATS[c].ruleset);
  await dnr.updateEnabledRulesets({ enableRulesetIds: enable, disableRulesetIds: disable });
  for (const id of EXTRA) {
    try { await dnr.updateEnabledRulesets({ enableRulesetIds: [id] }); } catch (e) { /* quota */ }
  }
}

// ---------- install / startup ----------
const DEFAULTS = { enabled: true, paused: [], autoUpdate: true, updateHours: 12, customFilters: '', totalBlocked: 0, cookies: true, popups: true, autoplay: true };
chrome.runtime.onInstalled.addListener(async () => {
  const st = await chrome.storage.local.get(DEFAULTS);
  await chrome.storage.local.set(st);
  const old = await chrome.storage.local.get({ cosmeticDelta: null });
  if (old.cosmeticDelta && old.cosmeticDelta.generic) await chrome.storage.local.remove(['cosmeticDelta', 'deltaRules', 'listVersions']); // pre-0.7 format
  await seedYoutube();
  if (st.enabled) await setRulesets(true);
  await ensureAlarm(true);
  updateFilters({ force: true }).then(applyCustom).catch(() => {});
});
chrome.runtime.onStartup.addListener(async () => {
  await ensureAlarm();
  const { lastCheck = 0, autoUpdate, updateHours } = await chrome.storage.local.get({ lastCheck: 0, autoUpdate: true, updateHours: 12 });
  if (autoUpdate && Date.now() - lastCheck > updateHours * 3600000) updateFilters().catch(() => {});
});
async function ensureAlarm(reset = false) {
  const { autoUpdate, updateHours } = await chrome.storage.local.get({ autoUpdate: true, updateHours: 12 });
  if (reset || !autoUpdate) await chrome.alarms.clear('filter-update');
  if (autoUpdate && !(await chrome.alarms.get('filter-update')))
    chrome.alarms.create('filter-update', { delayInMinutes: 5, periodInMinutes: updateHours * 60 });
}
chrome.alarms.onAlarm.addListener(async a => {
  if (a.name !== 'filter-update') return;
  const { autoUpdate, enabled } = await chrome.storage.local.get({ autoUpdate: true, enabled: true });
  if (autoUpdate && enabled) updateFilters().catch(() => {});
});

// ---------- messages from popup / options ----------
chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  const run = p => { p.then(reply, e => reply({ ok: false, error: String(e.message || e) })); return true; };
  switch (msg?.type) {
    case 'update-filters': return run(updateFilters({ force: true }));
    case 'get-stats': return run(getStats(msg.tabId));
    case 'reset-stats': return run(resetStats());
    case 'set-enabled': return run(setEnabled(msg.value));
    case 'apply-custom': return run(applyCustom());
    case 'set-setting': return run(setSetting(msg.key, msg.value));
    case 'block-element': return run(blockElement(msg.selector, _s.tab && _s.tab.url));
    case 'reschedule': return run(ensureAlarm(true).then(() => ({ ok: true })));
  }
});

async function setSetting(key, value) {
  await chrome.storage.local.set({ [key]: value });
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  if (enabled && (key === 'cookies' || key === 'popups')) { await setRulesets(true); await applyDynamic(); }
  return { ok: true };
}

async function setEnabled(on) {
  const dnr = chrome.declarativeNetRequest;
  await chrome.storage.local.set({ enabled: on });
  await setRulesets(on);
  if (!on) {
    const ids = (await dnr.getDynamicRules()).filter(r => r.id <= DYNAMIC_LIST_MAX_ID || r.id >= CUSTOM_ID_BASE).map(r => r.id);
    await dnr.updateDynamicRules({ removeRuleIds: ids });
    chrome.tabs.query({}).then(tabs => tabs.forEach(t => chrome.action.setBadgeText({ tabId: t.id, text: '' }).catch(() => {})));
  } else {
    applyDynamic().then(applyCustom).catch(() => {}); // re-applies downloaded + custom rules
    updateFilters().catch(() => {});
  }
  return { ok: true };
}

// ---------- element picker: saves "site##selector" as a custom filter ----------
async function blockElement(selector, tabUrl) {
  if (typeof selector !== 'string' || !selector.trim() || selector.length > 400 ||
      /[{}\n\r]|##|:-abp-|:has-text|:xpath|:matches-css|:style\(|:remove\(/.test(selector)) throw new Error('This selector cannot be saved');
  if (!tabUrl || !/^https?:/.test(tabUrl)) throw new Error('Open a normal web page first');
  const host = new URL(tabUrl).hostname.replace(/^www\./, '');
  const { customFilters } = await chrome.storage.local.get({ customFilters: '' });
  const line = host + '##' + selector.trim();
  if (!customFilters.split('\n').some(l => l.trim() === line)) {
    await chrome.storage.local.set({ customFilters: customFilters.replace(/\s*$/, '') + (customFilters.trim() ? '\n' : '') + line + '\n' });
  }
  await applyCustom();
  return { ok: true, host };
}

// ---------- custom user filters ----------
const CUSTOM_ID_BASE = 1000000;
async function applyCustom() {
  const dnr = chrome.declarativeNetRequest;
  const { customFilters, enabled } = await chrome.storage.local.get({ customFilters: '', enabled: true });
  // plain domain lines ("ads.example.com") become ||domain^ rules
  const text = customFilters.split('\n').map(l => {
    l = l.trim();
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(l) ? '||' + l + '^' : l;
  }).join('\n');
  const p = parseList(text);
  const rules = [...p.exc.values()].map(c => ({ priority: 3, action: { type: 'allow' }, condition: c }))
    .concat([...p.net.values()].map(c => ({ priority: 2, action: { type: 'block' }, condition: c })))
    .slice(0, 5000).map((r, i) => ({ ...r, id: CUSTOM_ID_BASE + i }));
  const old = (await dnr.getDynamicRules()).filter(r => r.id >= CUSTOM_ID_BASE).map(r => r.id);
  await dnr.updateDynamicRules({ removeRuleIds: old, addRules: enabled ? rules : [] });
  customAllow = new Set(rules.filter(r => r.action.type === 'allow').map(r => r.id));
  const dom = Object.fromEntries(Object.entries(p.dom).map(([k, v]) => [k, [...v]]));
  await chrome.storage.local.set({ customCosmetic: { generic: [...p.generic], dom } });
  return { ok: true, network: rules.length, hiding: p.generic.size + Object.keys(dom).length };
}

// ---------- block counter ----------
// onRuleMatchedDebug is available to unpacked extensions; allow-rules (exceptions) are skipped.
let meta, tabCounts, total = 0, ready, flushTimer;
const loadState = () => (ready ||= (async () => {
  meta = await (await fetch(chrome.runtime.getURL('meta.json'))).json();
  tabCounts = (await chrome.storage.session.get({ tabCounts: {} })).tabCounts;
  total = (await chrome.storage.local.get({ totalBlocked: 0 })).totalBlocked;
})());
let customAllow = new Set(); // ids of custom allow rules
let dynAllow = new Set();     // ids of downloaded delta rules that are allow-rules
chrome.declarativeNetRequest.onRuleMatchedDebug?.addListener(async info => {
  await loadState();
  const { rulesetId: rs, ruleId: id } = info.rule;
  let block;
  if (rs === '_dynamic') {
    if (id >= CUSTOM_ID_BASE) block = !customAllow.has(id);
    else if (id >= 100000) block = false;            // per-site pause rule
    else block = !dynAllow.has(id);
  } else block = id > (meta[rs] || 0);
  const tab = info.request.tabId;
  if (!block || tab < 0) return;
  tabCounts[tab] = (tabCounts[tab] || 0) + 1;
  total++;
  chrome.action.setBadgeBackgroundColor({ tabId: tab, color: '#047857' });
  chrome.action.setBadgeText({ tabId: tab, text: badge(tabCounts[tab]) }).catch(() => {});
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, 1500);
});
const badge = n => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));
async function flush() {
  await chrome.storage.session.set({ tabCounts });
  await chrome.storage.local.set({ totalBlocked: total });
}
chrome.webNavigation.onBeforeNavigate.addListener(async d => {
  if (d.frameId !== 0) return;
  await loadState();
  tabCounts[d.tabId] = 0;
  chrome.action.setBadgeText({ tabId: d.tabId, text: '' }).catch(() => {});
});
chrome.tabs.onRemoved.addListener(async id => { await loadState(); delete tabCounts[id]; });
async function getStats(tabId) {
  await loadState();
  const st = await chrome.storage.local.get({ lastUpdate: 0, lastError: '', updateStats: null, listVersions: {}, ytConfig: null, ytChecked: 0 });
  return { ok: true, tab: tabCounts[tabId] || 0, total, ...st };
}
async function resetStats() {
  await loadState(); total = 0; tabCounts = {}; await flush(); return { ok: true };
}
chrome.storage.local.get({ customCosmetic: null }); // warm
(async () => { // remember which downloaded/custom dynamic rules are allow-rules
  const rules = await chrome.declarativeNetRequest.getDynamicRules();
  dynAllow = new Set(rules.filter(r => r.id <= DYNAMIC_LIST_MAX_ID && r.action.type === 'allow').map(r => r.id));
  customAllow = new Set(rules.filter(r => r.id >= CUSTOM_ID_BASE && r.action.type === 'allow').map(r => r.id));
})();

// ---------- auto-update ----------
// Chrome cannot modify static rule files at runtime, so the downloaded lists are applied as
// a "delta": rules/selectors that are NOT already in the bundled copy go into dynamic rules
// (network) and extension storage (element hiding). Bundled rules stay in place.
let updating = null;
function updateFilters(opts = {}) {
  return (updating ||= doUpdate(opts)
    .then(async r => { await updateYoutube().catch(() => {}); return r; })
    .finally(() => { updating = null; }));
}

// YouTube-specific rules from uBlock Origin's lists (data only: JSON paths to prune, CSS selectors).
async function updateYoutube() {
  const texts = [];
  for (const url of YT_SOURCES) {
    try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) texts.push(await r.text()); } catch (e) {}
  }
  if (!texts.length) throw new Error('uBlock Origin lists unreachable');
  const rules = parseYoutubeRules(texts);
  if (!rules.prune.length) throw new Error('no YouTube rules found'); // list layout changed: keep what we have
  const { ytConfig } = await chrome.storage.local.get({ ytConfig: null });
  const same = ytConfig && JSON.stringify(ytConfig.prune) === JSON.stringify(rules.prune) &&
               JSON.stringify(ytConfig.selectors) === JSON.stringify(rules.selectors);
  await chrome.storage.local.set({ ytConfig: { ...rules, updated: same ? ytConfig.updated : Date.now() }, ytChecked: Date.now() });
}
async function seedYoutube() { // bundled snapshot, used until the first download works
  const { ytConfig } = await chrome.storage.local.get({ ytConfig: null });
  if (ytConfig) return;
  const snap = await (await fetch(chrome.runtime.getURL('yt-rules.json'))).json();
  await chrome.storage.local.set({ ytConfig: snap });
}

async function bundledKeys() {
  const keys = new Set();
  for (const f of BUNDLED) {
    const rules = await (await fetch(chrome.runtime.getURL(f + '.json'))).json();
    for (const r of rules) keys.add(ruleKey(r.action.type === 'allow', r.condition));
  }
  return keys;
}

const hashText = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return t.length + ':' + (h >>> 0).toString(36); };

async function doUpdate({ force = false } = {}) {
  const prev = await chrome.storage.local.get({ listVersions: {} });
  const fetched = [];
  const errors = [];
  for (const l of LISTS) {
    try {
      const res = await fetch(l.url, { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      if (text.length < 500 || !/^(\[Adblock|!)/i.test(text)) throw new Error('unexpected content');
      const parsed = parseList(text);
      parsed.version = parsed.version || hashText(text);
      fetched.push({ ...l, parsed });
    } catch (e) { errors.push(l.id + ': ' + String(e.message || e)); }
  }
  if (!fetched.length) {
    await chrome.storage.local.set({ lastCheck: Date.now(), lastError: errors.join('; ') });
    return { ok: false, error: errors.join('; ') };
  }
  const versions = { ...prev.listVersions, ...Object.fromEntries(fetched.map(f => [f.id, f.parsed.version])) };
  const unchanged = !force && fetched.every(f => prev.listVersions[f.id] === f.parsed.version);
  if (unchanged) {
    await chrome.storage.local.set({ lastCheck: Date.now(), lastError: errors.join('; ') });
    return { ok: true, unchanged: true };
  }

  // Network rules: delta vs bundled copy, kept per category so the switches in Settings can turn them off.
  const have = await bundledKeys();
  const deltaRules = {}, cosmeticDelta = {};
  const stats = { rules: 0, generic: 0, domains: 0, truncated: false };
  const prevStore = await chrome.storage.local.get({ deltaRules: {}, cosmeticDelta: {} });
  for (const cat of Object.keys(CATS)) {
    const mine = fetched.filter(f => f.cat === cat);
    if (!mine.length) { // list not downloaded this time: keep previous delta
      if (prevStore.deltaRules[cat]) deltaRules[cat] = prevStore.deltaRules[cat];
      if (prevStore.cosmeticDelta[cat]) cosmeticDelta[cat] = prevStore.cosmeticDelta[cat];
      continue;
    }
    const allow = [], block = [], seen = new Set();
    for (const { parsed } of mine) {
      for (const [k, cond] of parsed.exc) if (!have.has(k) && !seen.has(k)) { seen.add(k); allow.push(cond); }
      for (const [k, cond] of parsed.net) if (!have.has(k) && !seen.has(k)) { seen.add(k); block.push(cond); }
    }
    block.sort((a, b) => (a.urlFilter.startsWith('||') ? 0 : 1) - (b.urlFilter.startsWith('||') ? 0 : 1));
    const all = [...allow.map(c => ({ priority: 2, action: { type: 'allow' }, condition: c })),
                 ...block.map(c => ({ priority: 1, action: { type: 'block' }, condition: c }))];
    deltaRules[cat] = all.slice(0, DYN_CAP[cat]);
    if (all.length > DYN_CAP[cat]) stats.truncated = true;

    // Element hiding: delta vs the bundled css / domain map of this category.
    const bundledGeneric = new Set((await (await fetch(chrome.runtime.getURL(CATS[cat].css))).text())
      .split('\n').map(s => s.replace(/\{display:none!important\}$/, '')));
    const bundledDom = await (await fetch(chrome.runtime.getURL(CATS[cat].dom))).json();
    const gDelta = new Set(), dDelta = {};
    for (const { parsed } of mine) {
      for (const s of parsed.generic) if (!bundledGeneric.has(s)) gDelta.add(s);
      for (const [d, sels] of Object.entries(parsed.dom)) {
        const b = new Set(bundledDom[d] || []);
        const extra = [...sels].filter(s => !b.has(s));
        if (extra.length) dDelta[d] = [...new Set([...(dDelta[d] || []), ...extra])];
      }
    }
    cosmeticDelta[cat] = { generic: [...gDelta], dom: dDelta };
  }
  for (const cat of Object.keys(deltaRules)) stats.rules += deltaRules[cat].length;
  for (const c of Object.values(cosmeticDelta)) { stats.generic += c.generic.length; stats.domains += Object.keys(c.dom).length; }
  await chrome.storage.local.set({
    deltaRules, cosmeticDelta, listVersions: versions, lastCheck: Date.now(), lastUpdate: Date.now(),
    lastError: errors.join('; '), updateStats: stats
  });
  await applyDynamic();
  return { ok: true, stats };
}

// Puts the stored downloaded rules (of enabled categories) into Chrome as dynamic rules.
async function applyDynamic() {
  const dnr = chrome.declarativeNetRequest;
  const s = await chrome.storage.local.get({ ...SETTING_DEFAULTS, deltaRules: {} });
  const add = [];
  dynAllow = new Set();
  for (const [cat, rules] of Object.entries(s.deltaRules)) {
    if (CATS[cat].setting && !s[CATS[cat].setting]) continue;
    rules.forEach((r, i) => {
      const id = DYN_BASE[cat] + i;
      if (r.action.type === 'allow') dynAllow.add(id);
      add.push({ ...r, id });
    });
  }
  const old = (await dnr.getDynamicRules()).filter(r => r.id <= DYNAMIC_LIST_MAX_ID).map(r => r.id);
  await dnr.updateDynamicRules({ removeRuleIds: old, addRules: s.enabled ? add : [] });
}

// ---------- cosmetic injection ----------
const domainMaps = {};
const loadDomainMap = cat => (domainMaps[cat] ||= fetch(chrome.runtime.getURL(CATS[cat].dom)).then(r => r.json()));
let deltaCache;
async function loadDelta() {
  if (!deltaCache) {
    const s = await chrome.storage.local.get({ cosmeticDelta: {}, customCosmetic: { generic: [], dom: {} } });
    deltaCache = { ...s.cosmeticDelta };
    const ads = deltaCache.ads || { generic: [], dom: {} };
    const dom = { ...ads.dom };
    for (const [k, v] of Object.entries(s.customCosmetic.dom)) dom[k] = [...(dom[k] || []), ...v];
    deltaCache.ads = { generic: [...ads.generic, ...s.customCosmetic.generic], dom };
  }
  return deltaCache;
}
chrome.storage.onChanged.addListener(c => { if (c.cosmeticDelta || c.customCosmetic) deltaCache = undefined; });
const css = sels => sels.map(s => s + '{display:none!important}').join('\n');

chrome.webNavigation.onCommitted.addListener(async d => {
  if (!/^https?:/.test(d.url)) return;
  const s = await chrome.storage.local.get({ ...SETTING_DEFAULTS, paused: [] });
  if (!s.enabled) return;
  let top = d.url;
  if (d.frameId !== 0) { try { top = (await chrome.tabs.get(d.tabId)).url || d.url; } catch (e) {} }
  if (s.paused.includes(new URL(top).hostname)) return;
  const target = { tabId: d.tabId, frameIds: [d.frameId] };
  const inject = text => chrome.scripting.insertCSS({ target, css: text, origin: 'USER' }).catch(() => {});
  const delta = await loadDelta();
  const parts = new URL(d.url).hostname.split('.');
  for (const cat of Object.keys(CATS)) {
    if (CATS[cat].setting && !s[CATS[cat].setting]) continue;
    chrome.scripting.insertCSS({ target, files: [CATS[cat].css], origin: 'USER' }).catch(() => {});
    const dl = delta[cat] || { generic: [], dom: {} };
    if (dl.generic.length) inject(css(dl.generic));
    const map = await loadDomainMap(cat);
    const sels = [];
    for (let i = 0; i < parts.length - 1; i++) {
      const h = parts.slice(i).join('.');
      if (map[h]) sels.push(...map[h]);
      if (dl.dom[h]) sels.push(...dl.dom[h]);
    }
    if (sels.length) inject(css(sels));
  }
});
