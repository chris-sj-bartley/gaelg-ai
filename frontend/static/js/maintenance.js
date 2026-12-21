// Scheduled-maintenance banner: shown until the window ends, dismissable.
(() => {
  const notice = document.getElementById('maintenanceNotice');
  const dismiss = document.getElementById('dismissMaintenance');
  const expiry = Date.parse('2026-12-22T18:00:00Z');
  const storageKey = 'gaelgai-maintenance-notice-dismissed';
  let wasDismissed = false;
  try { wasDismissed = localStorage.getItem(storageKey) === 'true'; } catch (_) {}
  if (Date.now() < expiry && !wasDismissed) {
    notice.hidden = false;
    const updateHeight = () => document.documentElement.style.setProperty('--maintenance-height', `${notice.getBoundingClientRect().height}px`);
    updateHeight();
    if ('ResizeObserver' in window) new ResizeObserver(updateHeight).observe(notice);
    dismiss.addEventListener('click', () => {
      notice.hidden = true;
      document.documentElement.style.setProperty('--maintenance-height', '0px');
      try { localStorage.setItem(storageKey, 'true'); } catch (_) {}
    });
  }
})();
