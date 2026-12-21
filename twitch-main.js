// CoxAdBlocker: Twitch ad handling, runs in the page's own JS world at document_start.
//  1) hides ad banners/overlays (switch "Hide Twitch ad boxes")
//  2) EXPERIMENTAL stream swap (switch "Swap ad streams"): when Twitch's stream playlist contains an ad,
//     it plays the same stream from an alternate player type that usually has none. Twitch changes this
//     often, so it is best effort.
(() => {
  if (window.__coxTw) return;
  window.__coxTw = true;
  const root = document.documentElement;

  // <installHook>
  // Wraps scope.fetch so that HLS media playlists containing ad markers are replaced by a clean copy.
  // It runs both in the page and inside Twitch's player web worker, so it must not use anything outside `scope`.
  function installHook(scope, enabled) {
    const realFetch = scope.fetch.bind(scope);
    const CLIENT_ID = 'kimne78kx3ncx6brgo4mv6wki5h1ko';
    const TYPES = ['embed', 'site', 'autoplay', 'picture-by-picture'];
    const AD_RE = /stitched-ad|X-TV-TWITCH-AD|twitch-ad-quartile/;
    const TOKEN_QUERY = 'query PlaybackAccessToken_Template($login: String!, $isLive: Boolean!, $vodID: ID!, $isVod: Boolean!, $playerType: String!) { streamPlaybackAccessToken(channelName: $login, params: {platform: "web", playerBackend: "mediaplayer", playerType: $playerType}) @include(if: $isLive) { value signature __typename } videoPlaybackAccessToken(id: $vodID, params: {platform: "web", playerBackend: "mediaplayer", playerType: $playerType}) @include(if: $isVod) { value signature __typename } }';
    const masters = new Map();      // media playlist URL -> { channel, group, res }
    const backups = new Map();      // channel|type -> { time, list }
    const goodType = new Map();     // channel -> player type that worked last
    let lastChannel = '';
    // ad-break tracking: reported over a BroadcastChannel (works in the page and in the player worker)
    let inAd = false, replaced = false, bc = null;
    try { bc = new BroadcastChannel('cox-twitch'); } catch (e) { bc = null; }
    const report = (type, outcome) => { try { if (bc) bc.postMessage({ cox: 1, type, outcome }); } catch (e) { /* ignore */ } };

    function parseMaster(text) {
      const names = {}, out = [];
      const lines = text.split('\n').map(l => l.trim());
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l.startsWith('#EXT-X-MEDIA:')) {
          const g = /GROUP-ID="([^"]*)"/.exec(l), n = /NAME="([^"]*)"/.exec(l);
          if (g && n) names[g[1]] = n[1];
        } else if (l.startsWith('#EXT-X-STREAM-INF:')) {
          const url = lines[i + 1];
          if (!url || url.startsWith('#')) continue;
          const g = /VIDEO="([^"]*)"/.exec(l), r = /RESOLUTION=([0-9x]+)/.exec(l);
          out.push({ group: g ? g[1] : '', name: g ? names[g[1]] : '', res: r ? r[1] : '', url });
        }
      }
      return out;
    }
    async function backupMaster(channel, type) {
      const key = channel + '|' + type, hit = backups.get(key);
      if (hit && Date.now() - hit.time < 90000) return hit.list;
      let list = null;
      try {
        const g = await realFetch('https://gql.twitch.tv/gql', {
          method: 'POST',
          headers: { 'Client-ID': CLIENT_ID, 'Content-Type': 'text/plain;charset=UTF-8' },
          body: JSON.stringify({ operationName: 'PlaybackAccessToken_Template', query: TOKEN_QUERY,
            variables: { isLive: true, login: channel, isVod: false, vodID: '', playerType: type } })
        });
        const tok = (await g.json()).data.streamPlaybackAccessToken;
        const usher = 'https://usher.ttvnw.net/api/channel/hls/' + channel + '.m3u8?allow_source=true&allow_audio_only=true' +
          '&player=twitchweb&playlist_include_framerate=true&supported_codecs=avc1&p=' + Math.floor(Math.random() * 1e7) +
          '&sig=' + tok.signature + '&token=' + encodeURIComponent(tok.value);
        const m = await realFetch(usher);
        if (m.ok) list = parseMaster(await m.text());
      } catch (e) { list = null; }
      backups.set(key, { time: Date.now(), list });
      return list;
    }
    async function findClean(mediaUrl) {
      const info = masters.get(mediaUrl) || {};
      const channel = info.channel || lastChannel;
      if (!channel) return null;
      const order = [goodType.get(channel), ...TYPES].filter((t, i, a) => t && a.indexOf(t) === i);
      for (const type of order) {
        const list = await backupMaster(channel, type);
        if (!list || !list.length) continue;
        const pick = list.find(e => info.group && e.group === info.group) ||
                     list.find(e => info.res && e.res === info.res) ||
                     list.find(e => e.group !== 'audio_only') || list[0];
        try {
          const r = await realFetch(pick.url);
          if (!r.ok) continue;
          const text = await r.text();
          if (!AD_RE.test(text)) { goodType.set(channel, type); return text; }
        } catch (e) { /* try next type */ }
      }
      return null;
    }

    scope.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : input && input.url;
      if (!enabled() || !url || !/\.m3u8/.test(url)) return realFetch(input, init);
      const res = await realFetch(input, init);
      try {
        const u = /usher\.ttvnw\.net\/api\/(?:v2\/)?channel\/hls\/([^/?.]+)\.m3u8/.exec(url);
        if (u) { // master playlist: remember which media playlist is which quality
          lastChannel = u[1].toLowerCase();
          for (const e of parseMaster(await res.clone().text())) masters.set(e.url, { channel: lastChannel, group: e.group, res: e.res });
          return res;
        }
        const text = await res.clone().text();
        if (!AD_RE.test(text)) {
          if (inAd) { inAd = false; report('end', replaced ? 'swapped' : 'missed'); }
          return res;
        }
        const isNew = !inAd;
        if (isNew) { inAd = true; replaced = false; }
        const clean = await findClean(url);
        if (clean) {
          if (!replaced) { replaced = true; report('swapped'); }
          return new Response(clean, { status: 200, headers: { 'Content-Type': 'application/vnd.apple.mpegurl' } });
        }
        if (isNew) report('open');   // no clean stream: the page mutes the ad until it ends
      } catch (e) { /* fall through: play the original */ }
      return res;
    };
  }
  // </installHook>

  const on = k => root.dataset[k] !== 'off';
  const swapOn = () => root.dataset.coxTwitchSwap === 'on';

  // ----- stream swap (experimental, off by default) -----
  installHook(window, swapOn);
  // Ad-break events from the hook: mute an ad we could not swap, restore afterwards, and count outcomes.
  const mutedByUs = new Set();
  const muteAd = () => document.querySelectorAll('video').forEach(v => { if (!v.muted) { v.muted = true; mutedByUs.add(v); } });
  const unmute = () => { for (const v of mutedByUs) { try { v.muted = false; } catch (e) { /* ignore */ } } mutedByUs.clear(); };
  try {
    const bc = new BroadcastChannel('cox-twitch');
    bc.onmessage = e => {
      const m = e.data;
      if (!m || !m.cox) return;
      if (m.type === 'open') muteAd();
      else if (m.type === 'swapped') unmute();
      else if (m.type === 'end') {
        unmute();
        document.dispatchEvent(new CustomEvent('cox-twitch-stat', { detail: m.outcome === 'swapped' ? 'swapped' : 'missed' }));
      }
    };
  } catch (e) { /* BroadcastChannel unavailable */ }
  const OrigWorker = window.Worker;
  const HOOK_SRC = '(' + installHook.toString() + ')(self, function () { return true; });\n';
  window.Worker = class extends OrigWorker {
    constructor(url, opts) {
      let target = url;
      try {
        if (swapOn() && !(opts && opts.type === 'module')) {
          const href = new URL(String(url instanceof URL ? url.href : url), location.href).href;
          target = URL.createObjectURL(new Blob([HOOK_SRC + 'importScripts(' + JSON.stringify(href) + ');'],
                                                { type: 'application/javascript' }));
        }
      } catch (e) { target = url; }
      super(target, opts);
    }
  };

  // ----- hide ad boxes -----
  const H = 'html:not([data-cox-twitch-hide="off"]) ';
  const style = document.createElement('style');
  style.textContent = [
    '[data-a-target="video-ad-label"]', '[data-a-target="video-ad-countdown"]', '[data-test-selector="video-ad-label"]',
    '[data-test-selector="sad-overlay"]', '[data-a-target="player-ad-overlay"]', '.stream-display-ad__container',
    '.stream-display-ad', '[data-a-target="ads-banner"]', '[data-test-selector="ad-banner-default-text"]',
    '.player-ad-overlay', 'div[data-a-target="ad-container"]'
  ].map(s => H + s + '{display:none !important}').join('\n');
  (document.head || root).appendChild(style);
})();
