// Page shell: tabs, the hero ⇄ home transition, header nav. Loaded as a classic script in order from index.html: globals are shared across files.
async function withSpin(fn) {
  return await fn();
}

const splash = document.getElementById('splash');
const siteHeader = document.querySelector('.site-header');

const VALID_TABS = ['speak','listen','translate','timestamp','about','blog','feedback'];

// UI only — no history change
function showTab(name) {
  splash.classList.add('collapsed');
  siteHeader.classList.remove('nav-open');
  document.body.classList.remove('at-home');
  document.querySelectorAll('.nav-tab[data-tab]').forEach(b=>b.classList.toggle('active', b.dataset.tab===name));
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.toggle('active', p.id==='tab-'+name));
  window.scrollTo(0,0);
}
function showHome() {
  splash.classList.remove('collapsed');
  siteHeader.classList.remove('nav-open');
  document.body.classList.add('at-home');
  // Home scrolls onto About: the About panel is the content that sits beneath
  // the hero, so it is already in place when the hero slides away.
  document.querySelectorAll('.nav-tab[data-tab]').forEach(b=>b.classList.toggle('active', b.dataset.tab==='about'));
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.toggle('active', p.id==='tab-about'));
  window.scrollTo(0,0);
}

// ── Home ⇄ About scroll transition ────────────────────────────────────
// Scrolling down on the hero slides it up onto the About content (About is
// effectively the home page below the hero); scrolling up from the very top
// of that content slides the hero back down. Tab navigation (#hash) is
// untouched — this only applies while the URL has no hash.
let heroToggleAt = 0;
function heroDebounced() { return Date.now() - heroToggleAt > 600; }
function heroShown() { return document.body.classList.contains('at-home'); }
function homeShowsAbout() { return !location.hash && splash.classList.contains('collapsed'); }
function heroAtBottom() { return splash.scrollTop + splash.clientHeight >= splash.scrollHeight - 2; }
function collapseHeroToAbout() {
  heroToggleAt = Date.now();
  splash.classList.add('collapsed');
  siteHeader.classList.remove('nav-open');
  document.body.classList.remove('at-home');
  window.scrollTo(0,0);
}
function expandHero() { heroToggleAt = Date.now(); showHome(); }

// Hero ⇄ About is continuous with ordinary scrolling, in both directions: keep
// scrolling down at the bottom of the hero and it lifts onto About; keep scrolling
// up past the top of About and it comes back down — within the same trackpad flick,
// no pause needed. Wheel input is held only while the hero slides (TRANSITION_LOCK
// ms), so the flick's momentum can't immediately undo the transition it caused.
const TRANSITION_LOCK = 650;
let lockUntil = 0;
window.addEventListener('wheel', e => {
  const now = Date.now();
  if (now < lockUntil) { e.preventDefault(); return; }   // hero still sliding
  if (heroShown() && e.deltaY > 0 && heroAtBottom()) {
    e.preventDefault(); collapseHeroToAbout(); lockUntil = now + TRANSITION_LOCK;
  } else if (homeShowsAbout() && e.deltaY < 0 && window.scrollY === 0) {
    e.preventDefault(); expandHero(); lockUntil = now + TRANSITION_LOCK;
  }
}, {passive:false});
let heroTouchY = null;
splash.addEventListener('touchstart', e => { heroTouchY = e.touches[0].clientY; }, {passive:true});
splash.addEventListener('touchmove', e => {
  if (heroTouchY === null || !heroShown()) return;
  const dy = heroTouchY - e.touches[0].clientY;   // >0 = finger moving up = scrolling down
  if (dy > 50 && heroAtBottom() && heroDebounced()) { heroTouchY = null; collapseHeroToAbout(); }
}, {passive:true});
let pageTouchY = null;
window.addEventListener('touchstart', e => { pageTouchY = e.touches[0].clientY; }, {passive:true});
window.addEventListener('touchmove', e => {
  if (pageTouchY === null || heroShown()) return;
  const dy = e.touches[0].clientY - pageTouchY;   // >0 = finger moving down = scrolling up
  if (dy > 60 && homeShowsAbout() && window.scrollY === 0 && heroDebounced()) { pageTouchY = null; expandHero(); }
}, {passive:true});
function toggleNav() {
  const open = siteHeader.classList.toggle('nav-open');
  const h = document.getElementById('hamburgerBtn');
  if (h) h.setAttribute('aria-expanded', open);
}

// Navigation via the URL hash — robust in every context (no SecurityError, and no server
// rewrite needed: the hash is never sent to the server, so refresh / deep links just work).
function selectSplashTab(name) {
  if (location.hash.slice(1) !== name) location.hash = name; else showTab(name);
}
// "Home" is the About/landing page, shown pinned at its top — not the hero.
// We land in the no-hash "home shows About" state so scrolling up still brings
// the hero back down. Clearing a tab hash re-runs routeFromHash(); the goingHome
// flag tells it to settle on About rather than the hero (initial load and
// back/forward to the empty hash still show the hero).
let goingHome = false;
function goHome() {
  if (location.hash) { goingHome = true; location.hash = ''; }
  else { heroToggleAt = Date.now(); showTab('about'); }
}
function switchTab(name) { selectSplashTab(name); }
function goToContact() {
  selectSplashTab('about');
  setTimeout(() => { const el = document.querySelector('.about-contact-section'); if (el) el.scrollIntoView({behavior:'smooth', block:'center'}); }, 150);
}
