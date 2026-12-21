const $ = id => document.getElementById(id);
const toast = t => { const el = $('toast'); el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2200); };

async function load() {
  const s = await chrome.storage.local.get({ enabled: true, youtube: true, cookies: true, popups: true, autoplay: true, twitchHide: true, twitchSwap: false, twitchStats: { swapped: 0, missed: 0 }, paused: [], autoUpdate: true, updateHours: 12, customFilters: '', totalBlocked: 0, lastUpdate: 0, lastError: '', listVersions: {}, updateStats: null });
  $('version').textContent = 'v' + chrome.runtime.getManifest().version;
  $('sTotal').textContent = fmtNum(s.totalBlocked);
  $('sSites').textContent = s.paused.length;
  $('enabled').checked = s.enabled;
  $('youtube').checked = s.youtube;
  for (const k of ['cookies', 'popups', 'autoplay', 'twitchHide', 'twitchSwap']) $(k).checked = s[k];
  $('twStats').textContent = 'Swapped: ' + s.twitchStats.swapped + ' · Not removed: ' + s.twitchStats.missed;
  $('autoUpdate').checked = s.autoUpdate;
  const yc = (await chrome.storage.local.get({ ytConfig: null, ytChecked: 0 }));
  $('ytInfo').textContent = yc.ytConfig ? yc.ytConfig.prune.length + ' filter paths and ' + yc.ytConfig.selectors.length + ' selectors from uBlock Origin' + (yc.ytChecked ? ', checked ' + fmtTime(yc.ytChecked) : ', bundled snapshot') : 'No YouTube rules loaded.';
  $('hours').value = String(s.updateHours); $('hours').disabled = !s.autoUpdate;
  const v = Object.entries(s.listVersions).map(([k, x]) => k + ' ' + x).join(' · ');
  $('listInfo').textContent = s.autoUpdate ? 'Checks in the background.' : 'Automatic updates are off.';
  $('updInfo').textContent = s.lastError ? 'Last update failed: ' + s.lastError
    : 'Last updated: ' + fmtTime(s.lastUpdate) + (v ? ' — ' + v : '');
  if (document.activeElement !== $('custom')) $('custom').value = s.customFilters;
  const chips = $('sites'); chips.textContent = '';
  if (!s.paused.length) chips.innerHTML = '<span class="muted small">No sites allowed.</span>';
  for (const h of s.paused) {
    const c = document.createElement('span'); c.className = 'chip'; c.textContent = h;
    const x = document.createElement('button'); x.textContent = '×'; x.title = 'Remove'; x.setAttribute('aria-label', 'Remove ' + h);
    x.onclick = async () => { await setPaused(h, false); load(); };
    c.append(x); chips.append(c);
  }
  const rules = await chrome.declarativeNetRequest.getEnabledRulesets();
  let n = (await chrome.declarativeNetRequest.getDynamicRules()).length;
  const counts = await Promise.all(rules.map(id => fetch(chrome.runtime.getURL(({ ads: 'rules', easylist_core: 'easylist_core', easylist_more: 'easylist_more', easyprivacy: 'easyprivacy', cookies: 'cookies', annoy: 'annoy' })[id] + '.json')).then(r => r.json()).then(j => j.length)));
  n += counts.reduce((a, b) => a + b, 0);
  $('sRules').textContent = fmtNum(n);
}

$('enabled').onchange = async e => { await sendMsg({ type: 'set-enabled', value: e.target.checked }); toast(e.target.checked ? 'Blocking enabled' : 'Blocking disabled'); load(); };
$('youtube').onchange = async e => { await chrome.storage.local.set({ youtube: e.target.checked }); toast('YouTube blocking ' + (e.target.checked ? 'on' : 'off') + ' — reload YouTube tabs'); };
for (const k of ['cookies', 'popups', 'autoplay']) $(k).onchange = async e => { await sendMsg({ type: 'set-setting', key: k, value: e.target.checked }); toast('Saved — reload open pages'); };
for (const k of ['twitchHide', 'twitchSwap']) $(k).onchange = async e => { await chrome.storage.local.set({ [k]: e.target.checked }); toast('Saved — reload Twitch tabs'); };
$('twReset').onclick = async () => { await chrome.storage.local.set({ twitchStats: { swapped: 0, missed: 0 } }); toast('Twitch counters reset'); load(); };
$('resetStats').onclick = async () => { await sendMsg({ type: 'reset-stats' }); toast('Counter reset'); load(); };
$('autoUpdate').onchange = async e => { await chrome.storage.local.set({ autoUpdate: e.target.checked }); await sendMsg({ type: 'reschedule' }); load(); };
$('hours').onchange = async e => { await chrome.storage.local.set({ updateHours: +e.target.value }); await sendMsg({ type: 'reschedule' }); toast('Saved'); };
$('updateNow').onclick = async () => {
  $('updateNow').disabled = true; $('updInfo').textContent = 'Updating…';
  const r = await sendMsg({ type: 'update-filters' });
  $('updateNow').disabled = false; toast(r?.ok ? 'Lists are up to date' : 'Update failed'); load();
};
$('addSite').onclick = async () => {
  let h = $('newSite').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[\/?#].*$/, '').replace(/^www\./, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h)) return toast('Enter a domain like example.com');
  await setPaused(h, true); $('newSite').value = ''; toast(h + ' allowed'); load();
};
$('newSite').onkeydown = e => { if (e.key === 'Enter') $('addSite').click(); };
$('saveCustom').onclick = async () => {
  await chrome.storage.local.set({ customFilters: $('custom').value });
  const r = await sendMsg({ type: 'apply-custom' });
  $('customInfo').textContent = r?.ok ? r.network + ' blocking rules, ' + r.hiding + ' hiding rules active' : 'Error: ' + (r?.error || 'unknown');
  toast('Filters saved'); load();
};
chrome.storage.onChanged.addListener(c => { if (c.twitchStats) { const t = c.twitchStats.newValue || {}; $('twStats').textContent = 'Swapped: ' + (t.swapped || 0) + ' · Not removed: ' + (t.missed || 0); } if (c.totalBlocked) $('sTotal').textContent = fmtNum(c.totalBlocked.newValue); });
load();
