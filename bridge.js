// Isolated-world bridge: publishes the Distractions settings to the page-world script as data attributes.
(() => {
const root = document.documentElement;
let topHost = location.hostname;
try { const ao = location.ancestorOrigins; if (ao && ao.length) topHost = new URL(ao[ao.length - 1]).hostname; } catch (e) {}
const sync = () => chrome.storage.local.get({ enabled: true, paused: [], cookies: true, popups: true, autoplay: true, twitchHide: true, twitchSwap: false }, s => {
  const master = s.enabled && !s.paused.includes(topHost);
  const set = (k, v) => { root.dataset[k] = master && v ? 'on' : 'off'; };
  set('coxCookies', s.cookies); set('coxPopups', s.popups); set('coxAutoplay', s.autoplay);
    set('coxTwitchHide', s.twitchHide); set('coxTwitchSwap', s.twitchSwap);
});
sync();
chrome.storage.onChanged.addListener(sync);
})();
