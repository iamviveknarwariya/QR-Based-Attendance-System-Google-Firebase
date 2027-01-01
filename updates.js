(function () {
  'use strict';
  const current = document.querySelector('meta[name="taproll-release"]')?.content;
  if (!current || current === 'dev') return;
  const dirty = new Set();
  let pending = '', checking = false, applying = false;
  const banner = document.createElement('div');
  banner.className = 'update-banner';
  banner.hidden = true;
  banner.setAttribute('role', 'status');
  const message = document.createElement('span');
  message.textContent = 'A TapRoll update is ready. Finish editing to refresh.';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button primary';
  button.textContent = 'Update now';
  banner.append(message, button);
  document.body.append(banner);

  function busy() {
    const open = document.querySelector('dialog[open]');
    const receipt = document.getElementById('receiptResult');
    const checkin = document.getElementById('checkin');
    return Boolean(open || [...dirty].some(form => form.isConnected) ||
      (receipt && !receipt.hidden && checkin?.classList.contains('active')));
  }
  async function apply(force) {
    if (!pending || applying) return;
    if (busy() && !force) { banner.hidden = false; return; }
    if (force && busy() && !window.confirm('Update now? Unsaved entries or receipts may be lost.')) return;
    applying = true;
    try {
      const registration = await navigator.serviceWorker?.getRegistration();
      if (registration) await registration.update();
    } catch (_) {}
    const url = new URL(location.href);
    url.searchParams.set('taproll-release', pending);
    location.replace(url.href);
  }
  button.addEventListener('click', () => apply(true));
  document.addEventListener('input', event => {
    if (event.target.form) dirty.add(event.target.form);
  }, true);
  document.addEventListener('change', event => {
    if (event.target.form) dirty.add(event.target.form);
  }, true);
  document.addEventListener('submit', event => {
    const form = event.target;
    setTimeout(() => { dirty.delete(form); if (pending) apply(false); }, 100);
  }, true);
  document.addEventListener('reset', event => {
    dirty.delete(event.target);
    if (pending) setTimeout(() => apply(false), 100);
  }, true);
  document.addEventListener('close', event => {
    if (event.target.tagName === 'DIALOG') {
      event.target.querySelectorAll('form').forEach(form => dirty.delete(form));
      if (pending) setTimeout(() => apply(false), 100);
    }
  }, true);
  async function check() {
    if (checking || applying || !navigator.onLine) return;
    checking = true;
    try {
      const response = await fetch('/release.json?t='+Date.now(), {cache:'no-store'});
      if (!response.ok) return;
      const release = await response.json();
      if (typeof release.version !== 'string') return;
      if (release.version !== current) {
        pending = release.version;
        await apply(false);
      }
    } catch (_) { /* Retry when the connection returns. */ }
    finally { checking = false; }
  }
  window.addEventListener('online', check);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  navigator.serviceWorker?.addEventListener('controllerchange', check);
  setInterval(() => { if (!document.hidden) { if (pending) apply(false); else check(); } }, 15000);
  check();
})();
