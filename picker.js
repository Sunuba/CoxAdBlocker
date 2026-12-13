// CoxAdBlocker element picker: injected on demand from the popup ("Block element").
// Flow: hover + click an element -> Preview -> Block (saved as a "site##selector" custom filter).
(() => {
  if (window.__coxPicker) { window.__coxPicker.focus(); return; }

  const host = document.createElement('div');
  host.setAttribute('data-cox-picker', '');
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
  <style>
    *{box-sizing:border-box;font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
    .box{position:fixed;pointer-events:none;border:2px solid #10b981;background:rgba(16,185,129,.18);border-radius:3px;display:none}
    .box.sel{border-color:#e11d48;background:rgba(225,29,72,.15)}
    .tag{position:absolute;left:-2px;top:-22px;background:#047857;color:#fff;padding:1px 6px;border-radius:3px;font-size:11px;white-space:nowrap}
    .panel{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);width:min(440px,calc(100vw - 24px));pointer-events:auto;
      background:#fff;color:#0f1f1a;border:1px solid #d6e0dc;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.28);padding:12px 14px}
    @media(prefers-color-scheme:dark){.panel{background:#17211d;color:#e8f1ed;border-color:#26352f}input{background:#0e1512!important;color:#e8f1ed!important;border-color:#26352f!important}button{background:#17211d;color:#e8f1ed;border-color:#26352f!important}}
    .title{font-weight:700;margin-bottom:2px}.hint,.info{color:#667a72;font-size:12px}
    .info.bad{color:#e11d48}
    input{width:100%;margin:8px 0 2px;padding:7px 9px;border:1px solid #d6e0dc;border-radius:8px;font:12px ui-monospace,Menlo,Consolas,monospace;background:#f6f8f7;color:#0f1f1a}
    .row{display:flex;gap:6px;margin-top:8px}.row button{flex:1}
    button{padding:7px 8px;border:1px solid #d6e0dc;border-radius:9px;background:#fff;color:#0f1f1a;cursor:pointer;font-weight:600}
    button:hover:not(:disabled){border-color:#10b981}button:disabled{opacity:.45;cursor:default}
    button.primary{background:linear-gradient(135deg,#10b981,#047857);color:#fff;border-color:transparent}
    .toast{position:fixed;top:16px;left:50%;transform:translateX(-50%);background:#0f1f1a;color:#fff;padding:9px 16px;border-radius:10px;pointer-events:none}
  </style>
  <div class="box" id="hover"><span class="tag" id="tag"></span></div>
  <div class="box sel" id="chosen"></div>
  <div class="panel" id="panel">
    <div class="title">Block element</div>
    <div class="hint" id="hint">Click the element you want to remove. Esc cancels.</div>
    <div id="editor" hidden>
      <input id="sel" spellcheck="false" aria-label="CSS selector">
      <div class="info" id="info"></div>
      <div class="row"><button id="smaller" title="Select the inner element again">◀ Smaller</button><button id="larger" title="Select the parent element">Larger ▶</button><button id="again">Pick again</button></div>
    </div>
    <div class="row"><button id="preview" disabled>Preview</button><button id="block" class="primary" disabled>Block</button><button id="cancel">Cancel</button></div>
  </div>`;
  document.documentElement.appendChild(host);
  const $ = id => shadow.getElementById(id);

  // ---------- selector generation ----------
  const esc = s => CSS.escape(s);
  const count = sel => { try { return document.querySelectorAll(sel).length; } catch (e) { return -1; } };
  const unique = sel => count(sel) === 1;
  const stableId = id => id && !/\d{4,}|^[0-9]|[a-f0-9]{8,}/i.test(id);
  const stableClass = c => c.length < 40 && !/\d{3,}|^(css|sc|jsx|_)|^[a-z]{1,3}-?[0-9a-f]{5,}$|^(js-|is-|has-)|hover|active|focus|open|visible|shown|hidden|loaded|selected|current/i.test(c);
  const ATTRS = ['data-testid', 'data-test', 'data-component', 'data-slot', 'data-ad-slot', 'data-widget'];
  function part(el) {
    let s = el.tagName.toLowerCase();
    for (const a of ATTRS) { const v = el.getAttribute(a); if (v && v.length < 60) return s + '[' + a + '="' + v.replace(/"/g, '\\"') + '"]'; }
    const cls = [...el.classList].filter(stableClass).slice(0, 2);
    return s + cls.map(c => '.' + esc(c)).join('');
  }
  function buildSelector(el) {
    if (stableId(el.id) && unique('#' + esc(el.id))) return '#' + esc(el.id);
    const own = part(el);
    if (unique(own)) return own;
    const parts = []; let node = el;
    while (node && node.nodeType === 1 && node !== document.documentElement && node !== document.body) {
      let p = part(node);
      if (stableId(node.id)) { parts.unshift('#' + esc(node.id)); break; }
      const sibs = node.parentElement ? [...node.parentElement.children].filter(c => c.tagName === node.tagName) : [];
      if (sibs.length > 1 && count(parts.length ? parts.join(' > ') : p) !== 1) p += ':nth-of-type(' + (sibs.indexOf(node) + 1) + ')';
      parts.unshift(p);
      const sel = parts.join(' > ');
      if (unique(sel)) return sel;
      node = node.parentElement;
    }
    return parts.join(' > ') || el.tagName.toLowerCase();
  }

  // ---------- state ----------
  let mode = 'pick', cur = null, stack = [], hovered = null, previewing = false, previewStyle = null, raf = 0;
  const safe = el => el && el.nodeType === 1 && el !== document.documentElement && el !== document.body && !host.contains(el);
  const place = (box, el) => {
    if (!el) { box.style.display = 'none'; return; }
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  };
  const redraw = () => { raf = 0; place($('chosen'), mode === 'chosen' ? cur : null); if (mode === 'pick') place($('hover'), hovered); };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(redraw); };

  function setPreview(on) {
    previewing = on;
    previewStyle?.remove(); previewStyle = null;
    if (on) {
      previewStyle = document.createElement('style');
      previewStyle.textContent = $('sel').value + '{display:none !important}';
      document.documentElement.appendChild(previewStyle);
    }
    $('preview').textContent = on ? 'Undo preview' : 'Preview';
    $('block').disabled = !on;
    schedule();
  }
  function updateInfo() {
    const sel = $('sel').value.trim(), n = sel ? count(sel) : 0;
    const info = $('info');
    info.classList.toggle('bad', n < 1);
    info.textContent = n < 0 ? 'Not a valid selector.' : n === 0 ? 'Matches nothing on this page.'
      : 'Matches ' + n + ' element' + (n > 1 ? 's' : '') + (n > 1 ? ' (all will be hidden)' : '');
    $('preview').disabled = n < 1;
    $('block').disabled = !(previewing && n >= 1);
  }
  function choose(el) {
    cur = el; mode = 'chosen';
    $('hover').style.display = 'none';
    $('editor').hidden = false;
    $('hint').textContent = 'Check the highlighted element, press Preview, then Block.';
    $('sel').value = buildSelector(el);
    setPreview(false); updateInfo(); schedule();
    $('smaller').disabled = !stack.length;
    $('larger').disabled = !safe(el.parentElement);
  }
  function pickAgain() {
    setPreview(false); mode = 'pick'; cur = null; stack = [];
    $('editor').hidden = true; $('preview').disabled = true; $('block').disabled = true;
    $('hint').textContent = 'Click the element you want to remove. Esc cancels.';
    $('chosen').style.display = 'none'; schedule();
  }

  // ---------- page events (capture, so the site cannot react to picking) ----------
  const inUi = e => e.composedPath().includes(host);
  const swallow = e => { if (inUi(e)) return; e.preventDefault(); e.stopImmediatePropagation(); };
  const onMove = e => {
    if (inUi(e) || mode !== 'pick') return;
    hovered = safe(e.target) ? e.target : null;
    $('tag').textContent = hovered ? part(hovered) : '';
    schedule();
  };
  const onClick = e => {
    if (inUi(e)) return;
    swallow(e);
    if (mode === 'pick' && safe(e.target)) { stack = []; choose(e.target); }
  };
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  };
  const blockEvents = ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'auxclick', 'dblclick', 'contextmenu', 'touchstart', 'touchend'];
  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  for (const t of blockEvents) document.addEventListener(t, swallow, true);
  addEventListener('scroll', schedule, true);
  addEventListener('resize', schedule);

  function close() {
    setPreview(false);
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    for (const t of blockEvents) document.removeEventListener(t, swallow, true);
    removeEventListener('scroll', schedule, true);
    removeEventListener('resize', schedule);
    host.remove();
    delete window.__coxPicker;
  }
  window.__coxPicker = { focus() { host.style.display = ''; }, close };

  // ---------- panel buttons ----------
  $('cancel').onclick = close;
  $('again').onclick = pickAgain;
  $('larger').onclick = () => { if (cur && safe(cur.parentElement)) { stack.push(cur); choose(cur.parentElement); } };
  $('smaller').onclick = () => { if (stack.length) choose(stack.pop()); };
  $('sel').oninput = () => { setPreview(false); updateInfo(); };
  $('preview').onclick = () => { setPreview(!previewing); updateInfo(); };
  $('block').onclick = async () => {
    const selector = $('sel').value.trim();
    $('block').disabled = true;
    let res;
    try { res = await chrome.runtime.sendMessage({ type: 'block-element', selector }); } catch (e) { res = { ok: false, error: String(e.message || e) }; }
    if (!res || !res.ok) {
      $('info').classList.add('bad'); $('info').textContent = 'Could not save: ' + (res && res.error || 'unknown error'); $('block').disabled = false;
      return;
    }
    // keep it hidden on this page now; future loads are handled by the extension
    const keep = document.createElement('style');
    keep.setAttribute('data-cox-user-hide', '');
    keep.textContent = selector + '{display:none !important}';
    document.documentElement.appendChild(keep);
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = 'Element blocked on ' + res.host;
    shadow.appendChild(t);
    setPreview(false);
    $('panel').style.display = 'none'; $('chosen').style.display = 'none';
    setTimeout(close, 1400);
  };
})();
