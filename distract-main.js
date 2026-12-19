// CoxAdBlocker: blocks distractions in the page's own JS world.
//  - autoplaying videos          - cookie consent banners (auto-reject + unlock scrolling)
//  - newsletter / "don't leave" / exit-intent pop-ups
(() => {
  if (window.__coxDx) return;
  window.__coxDx = true;
  // Web apps (mail, office, video calls) have their own dialogs and event handling; leave them untouched.
  if (/^(outlook\.(cloud\.microsoft|office\.com|office365\.com|live\.com)|teams\.(microsoft|live)\.com|www\.office\.com|mail\.google\.com|docs\.google\.com|drive\.google\.com|calendar\.google\.com|meet\.google\.com)$/.test(location.hostname)) return;
  const root = document.documentElement;
  const on = k => root.dataset[k] !== 'off';
  const ua = navigator.userActivation;
  const touched = () => !!(ua && ua.hasBeenActive);   // any click/key/tap on this page so far
  const gesture = () => !!(ua && ua.isActive);        // a click/key/tap within the last few seconds

  // ---------- autoplay ----------
  const blocked = new Set();
  const origPlay = HTMLMediaElement.prototype.play;
  const isAuto = v => v instanceof HTMLVideoElement && !(v.srcObject instanceof MediaStream) && !touched();
  HTMLMediaElement.prototype.play = function (...a) {
    if (on('coxAutoplay') && isAuto(this)) {
      blocked.add(this);
      try { this.autoplay = false; this.removeAttribute('autoplay'); } catch (e) {}
      return Promise.reject(new DOMException('Autoplay blocked by CoxAdBlocker', 'NotAllowedError'));
    }
    return origPlay.apply(this, a);
  };
  const stop = e => {
    const v = e.target;
    if (on('coxAutoplay') && isAuto(v)) {
      blocked.add(v);
      try { v.pause(); v.autoplay = false; } catch (err) {}
    }
  };
  document.addEventListener('play', stop, true);
  document.addEventListener('loadstart', e => {
    const v = e.target;
    if (on('coxAutoplay') && v instanceof HTMLVideoElement && v.autoplay && isAuto(v)) {
      v.autoplay = false; v.removeAttribute('autoplay'); blocked.add(v);
    }
  }, true);
  // If the setting turns out to be off for this site, let what we held back play.
  new MutationObserver(() => {
    if (!on('coxAutoplay')) { for (const v of blocked) origPlay.call(v).catch(() => {}); blocked.clear(); }
  }).observe(root, { attributes: true, attributeFilter: ['data-cox-autoplay'] });

  // ---------- exit-intent ----------
  // Only listeners on document/window/body for mouseleave/mouseout/pointerleave are wrapped. Everything else is
  // passed to the browser untouched (same arguments, same errors), through a Proxy so the function still looks native.
  const wrapped = new WeakMap();
  const EXIT = /^(mouseleave|mouseout|pointerleave)$/;
  const isRoot = t => t === document || t === window || t === document.documentElement || t === document.body;
  const wrapExit = fn => {
    let w = wrapped.get(fn);
    if (!w) {
      w = function (ev) {
        // pointer leaving through the top edge of the window = "exit intent"
        if (on('coxPopups') && ev.clientY <= 0 && !ev.relatedTarget) return;
        return fn.apply(this, arguments);
      };
      wrapped.set(fn, w);
    }
    return w;
  };
  EventTarget.prototype.addEventListener = new Proxy(EventTarget.prototype.addEventListener, {
    apply(target, thisArg, args) {
      let a = args;
      try {
        if (typeof args[0] === 'string' && typeof args[1] === 'function' && EXIT.test(args[0]) && isRoot(thisArg)) {
          a = [args[0], wrapExit(args[1]), ...args.slice(2)];
        }
      } catch (e) { a = args; }
      return Reflect.apply(target, thisArg, a);
    }
  });
  EventTarget.prototype.removeEventListener = new Proxy(EventTarget.prototype.removeEventListener, {
    apply(target, thisArg, args) {
      let a = args;
      try {
        if (typeof args[1] === 'function' && wrapped.has(args[1])) a = [args[0], wrapped.get(args[1]), ...args.slice(2)];
      } catch (e) { a = args; }
      return Reflect.apply(target, thisArg, a);
    }
  });

  // ---------- cookie banners ----------
  const REJECT_BTN = [
    '#onetrust-reject-all-handler', '.ot-pc-refuse-all-handler', '#CybotCookiebotDialogBodyButtonDecline',
    '#didomi-notice-disagree-button', '.didomi-continue-without-agreeing', '[data-testid="uc-deny-all-button"]',
    '.cmplz-deny', '.cky-btn-reject', '.iubenda-cs-reject-btn', '.osano-cm-denyAll', '.cc-deny', '.cc-dismiss.cc-btn-deny',
    '#cn-refuse-cookie', '[data-cookie-refuse]', '.cn-decline', '[data-tid="banner-decline"]', '#truste-consent-required',
    '.js-cookie-reject', '#reject-all', '#cookie-reject', '.cookie-reject', 'button[aria-label="Reject all"]',
    '.qc-cmp2-summary-buttons button[mode="secondary"]', '.fc-cta-do-not-consent'
  ];
  const REJECT_TEXT = /^\s*(reject( all)?|decline( all)?|deny( all)?|refuse( all)?|disagree|(use |accept )?(only )?(strictly )?(necessary|essential|required)( cookies| only)?( only)?|only (necessary|essential|required)( cookies)?|continue without accepting|reject non-?essential|no,? thanks)\s*$/i;
  const CONSENT_BOX = '[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[id*="gdpr" i],[class*="gdpr" i],[id*="cmp" i],[role="dialog"],[aria-modal="true"]';
  const visible = el => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 20 && r.height > 20;
  };
  const done = new WeakSet();
  function rejectCookies() {
    for (const sel of REJECT_BTN) {
      let b; try { b = document.querySelector(sel); } catch (e) { continue; }
      if (b && !done.has(b)) { done.add(b); b.click(); return true; }
    }
    for (const box of document.querySelectorAll(CONSENT_BOX)) {
      if (done.has(box) || !visible(box) || box.textContent.length > 4000) continue;
      if (!/cookie|consent|gdpr|privacy|tracking/i.test(box.textContent)) continue;
      for (const b of box.querySelectorAll('button,[role="button"],a')) {
        if (REJECT_TEXT.test(b.textContent.trim()) && visible(b)) { done.add(box); b.click(); return true; }
      }
    }
    return false;
  }

  // ---------- newsletter / don't-leave overlays ----------
  const POPUP_TEXT = /(newsletter|subscribe|mailing list|sign up (for|to|now)|join (our|the|\d[\d,]*)|get (the )?(latest|our|exclusive|free)|don'?t miss|before you (go|leave)|wait[!,.]? ?(don'?t|before|a moment)|leaving so soon|don'?t leave|stay (in the loop|updated|informed)|exclusive (offer|deal|access)|\d+% off|discount code|unlock (your|a|an|\d))/i;
  const CAND = '[role="dialog"],[aria-modal="true"],[class*="modal" i],[class*="popup" i],[class*="pop-up" i],[class*="overlay" i],[class*="lightbox" i],[class*="newsletter" i],[class*="subscribe" i],[class*="optin" i],[class*="interstitial" i],[id*="modal" i],[id*="popup" i],[id*="overlay" i],[id*="newsletter" i],[id*="subscribe" i],[id*="optin" i]';
  const seen = new WeakSet();
  let hidAnything = false;
  function killPopups() {
    const vw = innerWidth, vh = innerHeight;
    for (const el of document.querySelectorAll(CAND)) {
      if (seen.has(el) || el === document.body || el === root) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (cs.position !== 'fixed' && cs.position !== 'absolute' && cs.position !== 'sticky') continue;
      const r = el.getBoundingClientRect();
      if (r.width * r.height < vw * vh * 0.12) continue;           // too small to be a take-over
      seen.add(el);
      if (gesture()) continue;                                      // opened by the user: leave it
      const text = (el.innerText || '').slice(0, 3000);
      if (!POPUP_TEXT.test(text)) continue;
      if (el.querySelector('input[type="password"]')) continue;     // login / sign-in dialogs
      if (/cookie|consent|gdpr/i.test(text) && !/newsletter|subscribe/i.test(text)) continue; // handled by cookie logic
      if (!(el.querySelector('input[type="email"],input[name*="email" i],button,[role="button"],a') )) continue;
      el.style.setProperty('display', 'none', 'important');
      hidAnything = true;
    }
    if (hidAnything) {
      // remove the dimmed backdrop: a large fixed element with (almost) no text
      for (const el of document.body ? document.body.children : []) {
        const cs = getComputedStyle(el);
        if ((cs.position === 'fixed') && cs.display !== 'none' && (el.innerText || '').trim().length < 5) {
          const r = el.getBoundingClientRect();
          if (r.width >= vw * 0.9 && r.height >= vh * 0.9) el.style.setProperty('display', 'none', 'important');
        }
      }
    }
  }
  // Pages lock scrolling while a banner is open; give it back once the banner is gone.
  function unlockScroll() {
    for (const el of [root, document.body]) {
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (cs.overflow === 'hidden' || cs.overflowY === 'hidden') el.style.setProperty('overflow', 'auto', 'important');
      if (el === document.body && cs.position === 'fixed') el.style.setProperty('position', 'static', 'important');
    }
  }
  function anyModalVisible() {
    for (const el of document.querySelectorAll('[role="dialog"],[aria-modal="true"]')) if (visible(el)) return true;
    return false;
  }

  let timer = 0;
  function scan() {
    timer = 0;
    if (!document.body) return;
    let touchedSomething = false;
    if (on('coxCookies') && !gesture()) touchedSomething = rejectCookies();
    if (on('coxPopups')) killPopups();
    if (hidAnything || touchedSomething || (on('coxCookies') && cookieBoxHidden())) {
      setTimeout(() => { if (!anyModalVisible()) unlockScroll(); }, 400);
    }
  }
  function cookieBoxHidden() { // a cookie banner exists but is hidden (by the filter lists) while the page is scroll-locked
    const locked = [root, document.body].some(el => el && /hidden/.test(getComputedStyle(el).overflow + getComputedStyle(el).overflowY));
    if (!locked) return false;
    for (const el of document.querySelectorAll('[id*="cookie" i],[class*="cookie" i],[id*="consent" i],[class*="consent" i],[id*="gdpr" i],[class*="gdpr" i]')) {
      if (getComputedStyle(el).display === 'none') return true;
    }
    return false;
  }
  const schedule = () => { if (!timer) timer = setTimeout(scan, 350); };
  const start = () => {
    new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
    schedule();
    // late pop-ups (timers, scroll-triggered)
    let n = 0; const iv = setInterval(() => { schedule(); if (++n > 40) clearInterval(iv); }, 1500);
    addEventListener('scroll', schedule, { passive: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
