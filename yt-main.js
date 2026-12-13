// CoxAdBlocker: YouTube ad handling, runs in the page's own JS world at document_start.
// 1) strips ad data from player/feed responses  2) skips ads that still start  3) hides ad UI.
(() => {
  if (window.__coxYt) return;
  window.__coxYt = true;
  const root = document.documentElement;
  const on = () => root.dataset.coxAds !== 'off';

  const AD_KEYS = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams'];
  const AD_ITEMS = /^(adSlotRenderer|promotedSparklesWebRenderer|promotedSparklesTextSearchRenderer|promotedVideoRenderer|compactPromotedVideoRenderer|searchPyvRenderer|displayAdRenderer|inFeedAdLayoutRenderer|bannerPromoRenderer|statementBannerRenderer|brandVideoSingletonRenderer|brandVideoShelfRenderer|primetimePromoRenderer|adBreakServiceRenderer)$/;
  const isAdItem = it => {
    for (const k in it) {
      if (AD_ITEMS.test(k)) return true;
      const c = it[k] && it[k].content; // richItemRenderer wraps the real renderer in .content
      if (c && typeof c === 'object') for (const k2 in c) if (AD_ITEMS.test(k2)) return true;
    }
    return false;
  };
  function clean(o, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 14) return o;
    if (Array.isArray(o)) {
      for (let i = o.length - 1; i >= 0; i--) {
        const it = o[i];
        if (it && typeof it === 'object' && !Array.isArray(it) && isAdItem(it)) o.splice(i, 1);
        else clean(it, depth + 1);
      }
      return o;
    }
    for (const k of AD_KEYS) if (k in o) delete o[k];
    for (const k in o) clean(o[k], depth + 1);
    return o;
  }
  // Rules downloaded from uBlock Origin's lists (set by the bridge script as data).
  let cfg = { prune: [], selectors: [] };
  const segsOf = p => p.split('.').map(x => (x === '[-]' ? '[]' : x));
  function prunePath(o, segs, i = 0, depth = 0) {
    if (!o || typeof o !== 'object' || depth > 20) return;
    const seg = segs[i], last = i === segs.length - 1;
    if (seg === '[]' || seg === '*') {
      if (last) return;
      for (const k in o) prunePath(o[k], segs, i + 1, depth + 1);
    } else if (last) delete o[seg];
    else prunePath(o[seg], segs, i + 1, depth + 1);
  }
  function scrub(x) {
    clean(x);
    for (const segs of cfg.prunes || []) prunePath(x, segs);
    return x;
  }
  const isApi = x => x && typeof x === 'object' && (Array.isArray(x) ? x.some(e => e && (e.playerResponse || e.responseContext)) : x.responseContext || x.playerResponse || x.adPlacements || x.playerAds || x.reelWatchSequenceResponse);

  // Data the page boots with.
  for (const name of ['ytInitialPlayerResponse', 'ytInitialData']) {
    let val;
    Object.defineProperty(window, name, {
      configurable: true,
      get: () => val,
      set: v => { try { if (on()) scrub(v); } catch (e) {} val = v; }
    });
  }
  // Data fetched later (navigation, next video).
  const origParse = JSON.parse;
  JSON.parse = function (...a) {
    const r = origParse.apply(this, a);
    try { if (on() && isApi(r)) scrub(r); } catch (e) {}
    return r;
  };
  const origJson = Response.prototype.json;
  Response.prototype.json = async function () {
    const r = await origJson.call(this);
    try { if (on() && /\/youtubei\/v1\//.test(this.url)) scrub(r); } catch (e) {}
    return r;
  };

  // Fallback: if an ad still starts, mute it, fast-forward to the end and press Skip.
  let saved = null;
  const SKIP = '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-ad-skip-button-container button, .videoAdUiSkipButton';
  function tick() {
    if (!on()) return;
    const player = document.querySelector('.html5-video-player');
    const v = document.querySelector('video.html5-main-video') || document.querySelector('video');
    if (player && v && player.classList.contains('ad-showing')) {
      if (!saved) saved = { muted: v.muted, rate: v.playbackRate };
      v.muted = true;
      try { v.playbackRate = 16; } catch (e) {}
      if (isFinite(v.duration) && v.duration > 0) { try { v.currentTime = v.duration; } catch (e) {} }
      document.querySelector(SKIP)?.click();
      document.querySelector('.ytp-ad-overlay-close-button')?.click();
    } else if (saved && v) {
      v.muted = saved.muted; v.playbackRate = saved.rate; saved = null;
    }
    // "Ad blockers are not allowed" wall
    const wall = document.querySelector('ytd-enforcement-message-view-model');
    if (wall) {
      (wall.closest('tp-yt-paper-dialog') || wall).remove();
      document.querySelector('tp-yt-iron-overlay-backdrop')?.remove();
      document.body && (document.body.style.overflow = '');
      if (v && v.paused) v.play().catch(() => {});
    }
  }
  setInterval(tick, 300);

  // Hide ad UI that is already on screen (built-in list + selectors from uBlock Origin).
  const H = 'html:not([data-cox-ads="off"]) ';
  const BASE = ['#masthead-ad', '#player-ads', '.video-ads', '.ytp-ad-module', '.ytp-ad-overlay-container',
    '.ytp-ad-image-overlay', 'ytd-ad-slot-renderer', 'ytd-in-feed-ad-layout-renderer',
    'ytd-display-ad-renderer', 'ytd-promoted-sparkles-web-renderer', 'ytd-promoted-video-renderer',
    'ytd-banner-promo-renderer', 'ytd-statement-banner-renderer', 'ytd-companion-slot-renderer',
    'ytd-action-companion-ad-renderer', 'ytd-player-legacy-desktop-watch-ads-renderer',
    'ytd-rich-item-renderer:has(> #content > ytd-ad-slot-renderer)', 'ytd-brand-video-singleton-renderer',
    'ytm-promoted-sparkles-web-renderer', '.ytd-merch-shelf-renderer:has(ytd-ad-slot-renderer)'];
  const style = document.createElement('style');
  function paint() {
    // one rule per selector so a single invalid downloaded selector cannot break the others
    style.textContent = [...BASE, ...cfg.selectors].map(x => H + x + '{display:none !important}').join('\n');
  }
  paint();
  (document.head || root).appendChild(style);

  function setConfig(json) {
    try {
      const c = JSON.parse(json);
      cfg = { selectors: Array.isArray(c.selectors) ? c.selectors : [],
              prunes: (Array.isArray(c.prune) ? c.prune : []).map(segsOf) };
      paint();
    } catch (e) {}
  }
  if (root.dataset.coxYtCfg) setConfig(root.dataset.coxYtCfg);
  document.addEventListener('cox-yt-config', () => setConfig(root.dataset.coxYtCfg || '{}'));
})();
