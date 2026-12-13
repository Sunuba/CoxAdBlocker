// Isolated-world bridge: tells the page-world YouTube script whether blocking is active.
(() => {
const root = document.documentElement;
const sync = () => chrome.storage.local.get({ enabled: true, youtube: true, paused: [] }, s => {
  const off = !s.enabled || s.youtube === false || s.paused.includes(location.hostname);
  root.dataset.coxAds = off ? 'off' : 'on';
});
sync();
chrome.storage.onChanged.addListener(sync);

// Downloaded YouTube rules (prune paths + selectors) are handed to the page-world script as data.
const sendCfg = () => chrome.storage.local.get({ ytConfig: null }, ({ ytConfig }) => {
  if (!ytConfig) return;
  root.dataset.coxYtCfg = JSON.stringify({ prune: ytConfig.prune, selectors: ytConfig.selectors });
  document.dispatchEvent(new Event('cox-yt-config'));
});
sendCfg();
chrome.storage.onChanged.addListener(c => { if (c.ytConfig) sendCfg(); });
})();
