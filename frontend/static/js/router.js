// Hash routing; runs once on load, so it comes after shell.js and blog.js. Loaded as a classic script in order from index.html: globals are shared across files.
// Resolve the current hash to a view
function routeFromHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#\/?/,''));
  const slash = raw.indexOf('/');
  const seg = (slash === -1 ? raw : raw.slice(0, slash)).toLowerCase();
  const sub = slash === -1 ? '' : raw.slice(slash + 1);          // e.g. blog/<slug>
  if (seg === 'blog') { showTab('blog'); showBlogRoute(sub); }
  else if (VALID_TABS.includes(seg)) { showTab(seg); }
  else if (goingHome) { goingHome = false; heroToggleAt = Date.now(); showTab('about'); }
  else { showHome(); }
}

// Back / forward moves between tabs; deep link / refresh opens the right tab
window.addEventListener('hashchange', routeFromHash);
routeFromHash();
