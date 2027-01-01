(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const week = 7 * 24 * 60 * 60 * 1000;
  const reminderKey = 'taproll-install-reminder-v1';
  let promptEvent = null;
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function readReminder() {
    try { return Number(localStorage.getItem(reminderKey)) || 0; } catch (_) { return 0; }
  }
  function remember() {
    try { localStorage.setItem(reminderKey, String(Date.now())); } catch (_) {}
  }
  function dismiss() { $('installBanner').hidden = true; remember(); }
  function help() {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    $('installInstructions').textContent = ios
      ? 'In Safari, tap Share, then Add to Home Screen, and confirm Add.'
      : 'Open your browser menu and look for Install app or Add to Home screen. If that option is unavailable, try Chrome or Edge on a supported device.';
    $('installHelp').showModal();
  }
  async function install() {
    if (standalone()) { dismiss(); return; }
    if (!promptEvent) { help(); return; }
    const event = promptEvent;
    promptEvent = null;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === 'accepted') dismiss();
    } catch (_) { help(); }
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = null;
    dismiss();
    $('appInstall').hidden = true;
  });
  $('bannerInstall').addEventListener('click', install);
  $('appInstall').addEventListener('click', install);
  $('dismissInstall').addEventListener('click', dismiss);
  $('closeInstallHelp').addEventListener('click', () => $('installHelp').close());
  $('doneInstallHelp').addEventListener('click', () => $('installHelp').close());
  const banner = $('installBanner');
  let start = null;
  banner.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) return;
    start = {x:event.clientX, y:event.clientY};
  });
  banner.addEventListener('pointerup', event => {
    if (start && Math.abs(event.clientX-start.x) > 65 && Math.abs(event.clientY-start.y) < 55) dismiss();
    start = null;
  });
  banner.addEventListener('pointercancel', () => { start = null; });
  if (standalone()) {
    $('appInstall').hidden = true;
  } else if (Date.now() - readReminder() >= week) {
    banner.hidden = false;
    remember();
  }
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
})();