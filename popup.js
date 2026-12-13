const $ = id => document.getElementById(id);
let tabId, host = '';

async function refresh() {
  const s = await sendMsg({ type: 'get-stats', tabId });
  $('tabCount').textContent = fmtNum(s.tab);
  $('total').textContent = fmtNum(s.total);
  $('status').textContent = s.lastError ? 'Update failed: ' + s.lastError : 'Lists updated: ' + fmtTime(s.lastUpdate);
}
function render({ enabled, paused }) {
  $('enabled').checked = enabled;
  $('hero').classList.toggle('off', !enabled);
  const on = enabled && !paused.includes(host);
  $('siteOn').checked = !paused.includes(host);
  $('siteOn').disabled = !host || !enabled;
  $('siteState').textContent = !enabled ? 'CoxAdBlocker is off' : paused.includes(host) ? 'Paused on this site' : 'Protected';
}

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  try { if (/^https?:/.test(tab.url)) host = new URL(tab.url).hostname; } catch (e) {}
  $('site').textContent = host || 'This page';
  render(await chrome.storage.local.get({ enabled: true, paused: [] }));
  refresh(); setInterval(refresh, 1000);

  $('enabled').onchange = async e => {
    await sendMsg({ type: 'set-enabled', value: e.target.checked });
    render(await chrome.storage.local.get({ enabled: true, paused: [] }));
  };
  $('siteOn').onchange = async e => {
    await setPaused(host, !e.target.checked);
    render(await chrome.storage.local.get({ enabled: true, paused: [] }));
    chrome.tabs.reload(tabId);
  };
  $('update').onclick = async () => {
    $('update').disabled = true; $('status').textContent = 'Updating…';
    await sendMsg({ type: 'update-filters' });
    $('update').disabled = false; refresh();
  };
  $('pick').disabled = !host;
  $('pick').onclick = async () => {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['picker.js'] });
      window.close();
    } catch (e) { $('status').textContent = 'Cannot pick elements on this page.'; }
  };
  $('options').onclick = () => chrome.runtime.openOptionsPage();
})();
