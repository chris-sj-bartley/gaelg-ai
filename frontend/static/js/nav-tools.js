// Header Tools menu open/close. Loaded as a classic script in order from index.html: globals are shared across files.
// Header Tools menu: opens on click (desktop); closes on picking a tool, clicking
// elsewhere or Escape. On phones the menu is always laid out inside the hamburger panel.
(() => {
  const tools = document.querySelector('.nav-tools');
  const toggle = tools.querySelector('.nav-tools-toggle');
  const setOpen = open => { tools.classList.toggle('open', open); toggle.setAttribute('aria-expanded', open); };
  toggle.addEventListener('click', e => { e.stopPropagation(); setOpen(!tools.classList.contains('open')); });
  tools.querySelectorAll('.nav-tab').forEach(b => b.addEventListener('click', () => setOpen(false)));
  document.addEventListener('click', e => { if (!tools.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
})();
