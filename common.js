// Helpers shared by popup and options pages.
const pauseId = host => 100000 + [...host].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 900000, 7);
async function setPaused(host, paused) {
  const { paused: list } = await chrome.storage.local.get({ paused: [] });
  const set = new Set(list);
  paused ? set.add(host) : set.delete(host);
  await chrome.storage.local.set({ paused: [...set] });
  // An allow-rule overrides all block rules for pages on this site.
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [pauseId(host)],
    addRules: paused ? [{ id: pauseId(host), priority: 10, action: { type: 'allowAllRequests' },
      condition: { requestDomains: [host], resourceTypes: ['main_frame', 'sub_frame'] } }] : []
  });
}
const fmtNum = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n.toLocaleString();
const fmtTime = t => t ? new Date(t).toLocaleString() : 'never';
const sendMsg = m => chrome.runtime.sendMessage(m);
