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

const API_BASE='', MAX_CHARS=500;

// Keep the browser's default auto-gain — iOS mic levels are extremely low without it,
// which makes the ASR model output nonsense (server-side loudnorm is the safety net).
// Still pick a mime type the browser actually supports (iOS may record mp4, not webm).
const AUDIO_CONSTRAINTS={audio:true};
function bestAudioMime(){
  const cands=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/mpeg'];
  if(window.MediaRecorder && MediaRecorder.isTypeSupported){
    for(const m of cands){ if(MediaRecorder.isTypeSupported(m)) return m; }
  }
  return '';
}
function newRecorder(stream){ const m=bestAudioMime(); return m ? new MediaRecorder(stream,{mimeType:m}) : new MediaRecorder(stream); }
function recFile(rec, chunks){
  const base=(rec.mimeType||'audio/webm').split(';')[0];
  const ext=/mp4|m4a|aac/i.test(base)?'mp4':(/mpeg|mp3/i.test(base)?'mp3':(/ogg/i.test(base)?'ogg':'webm'));
  return new File([new Blob(chunks,{type:base})], 'recording.'+ext, {type:base});
}

function createMicrophoneRecorder(button, {onRecorded, onStatus, onError, onState, maxSeconds=30}) {
  let recorder = null, chunks = [], timer = null;
  function stop() { if (recorder?.state === 'recording') recorder.stop(); }
  button.addEventListener('click', async () => {
    if (recorder?.state === 'recording') { stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia(AUDIO_CONSTRAINTS);
      chunks = [];
      recorder = newRecorder(stream);
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        clearInterval(timer);
        stream.getTracks().forEach(track => track.stop());
        button.classList.remove('recording');
        onState?.(false);
        button.disabled = true;
        try { await onRecorded(recFile(recorder, chunks)); }
        catch (error) { onError(error); }
        finally { button.disabled = false; }
      };
      recorder.start();
      button.classList.add('recording');
      onState?.(true);
      let seconds = 0;
      timer = setInterval(() => {
        seconds++;
        onStatus?.(seconds, maxSeconds);
        if (seconds >= maxSeconds) stop();
      }, 1000);
    } catch (error) { onError(error); }
  });
  return { stop };
}

// ── i18n ──────────────────────────────────────────────────────────────
let currentLang = 'en';

const T = {
  en: {
    'hero.h1':            'AI tools for the<br><em>Manx language</em>',
    'hero.p':             'Speech synthesis, recognition, and translation, built to help preserve and promote Gaelg in the digital age.',
    'tab.home':           'Home',
    'tab.tools':          'Tools',
    'tab.speak':          'Speak',
    'tab.listen':         'Listen',
    'tab.translate':      'Translate',
    'tab.blog':           'Blog',
    'tab.feedback':       'Feedback',
    'sec.blog.h2':        'Blog',
    'sec.blog.p':         'Notes on the project: progress, releases, and thoughts on Manx language technology.',
    'blog.loading':       'Loading…',
    'blog.empty':         'No posts yet. Check back soon.',
    'blog.error':         'Posts could not be loaded.',
    'blog.notfound':      'That post could not be found.',
    'blog.back':          'All posts',
    'sec.feedback.h2':    'Feedback',
    'sec.feedback.p':     "Tell me what works, what doesn't, or what you'd like to see next. The form is <strong>completely anonymous</strong>. Nothing about you is sent unless you write it in the message. Keep an eye on the <a href='#blog' style='color:var(--orange-mid);text-decoration:underline;text-underline-offset:2px;'>Blog</a> for fixes and updates.",
    'lbl.feedback.topic': 'Topic',
    'placeholder.feedback': 'Write your feedback here…',
    'btn.feedback':       'Send feedback',
    'btn.feedback.loading': 'Sending…',
    'js.feedback.empty':  'Please write a message first.',
    'js.feedback.sent':   'Gura mie ayd, thank you! Your feedback has been sent.',
    'js.feedback.fail':   'Could not send feedback. Please try again later.',
    'sec.speak.h2':       'Text to Speech',
    'sec.speak.p':        'Type or paste Manx text and listen to it spoken aloud. Due to compute constraints, text is limited to <strong>500 characters</strong>.',
    'sec.listen.h2':      'Automatic Speech Recognition',
    'sec.listen.p':       'Upload a Manx audio file or record directly, then transcribe. Due to compute constraints, clips must be <strong>30 seconds or under</strong>. For longer files or projects, <a href="#" onclick="switchTab(\'about\');return false;" style="color:var(--orange-mid);text-decoration:underline;text-underline-offset:2px;">please get in touch</a>.',
    'sec.translate.h2':   'Translation',
    'sec.translate.p':    'Translate between Manx and English. Due to compute constraints, text is limited to <strong>500 characters</strong>.',
    'sec.about.h2':       'Home',
    'card.voice':         'Manx Voice',
    'lbl.speed':          'Speed',
    'placeholder.speak':  "Enter Manx text to synthesise\u2026",
    'btn.synth':          'Synthesise',
    'btn.synth.loading':  'Synthesising\u2026',
    'card.upload':        'Upload Manx audio',
    'btn.transcribe':     'Transcribe',
    'btn.transcribe.loading': 'Transcribing\u2026',
    'tab.timestamp':      'Timestamp',
    'sec.timestamp.h2':   'Timestamping',
    'sec.timestamp.p':    '<p>Upload a Manx recording <strong>and its transcript</strong> to get word- or phrase-level timestamps, useful for subtitles and audio labelling. Longer recordings (up to 30 mins) are fine here. Alignment can take a few minutes.</p><p>This tool works best with:</p><ul><li>High-quality audio</li><li>Non-overlapping speech</li><li>Verbatim transcript (no speaker labels/other metadata)</li><li>Numbers spelled out (e.g., \u201c1920\u201d \u2192 \u201cnineteen twenty\u201d)</li><li>Contractions expanded (e.g., \u201cDr.\u201d \u2192 \u201cDoctor\u201d)</li></ul><p>It will work somewhat without these but may not be as reliable. I am working to improve robustness to these conditions.</p>',
    'card.ts.upload':     'Upload audio',
    'card.ts.transcript': 'Paste the transcript',
    'placeholder.ts':     'Paste the transcript of the recording here\u2026 (plain text; numbers written as words work best)',
    'lbl.ts.detail':      'Detail',
    'opt.ts.word':        'Word-level',
    'opt.ts.phrase':      'Phrase-level',
    'btn.timestamp':      'Timestamp',
    'btn.timestamp.loading': 'Working\u2026',
    'lbl.ts.results':     'Timestamps',
    'card.record':        'Record your Manx',
    'lbl.transcription':  'Transcription',
    'placeholder.translate': 'Enter text or record your voice to translate\u2026',
    'output.translate':   'Translation will appear here\u2026',
    'translate.disclaimer': 'This translation likely contains errors. To request an official translation, <a href="https://www.learnmanx.com/resources/translations/" target="_blank" rel="noopener" style="color:var(--orange-mid);text-decoration:underline;text-underline-offset:2px;">click here</a>.',
    'btn.translate':      'Translate',
    'btn.translate.loading': 'Translating\u2026',
    'js.lbl.output':      'Synthesised Voice',
    'js.lbl.error':       'Error',
    'js.download':        '\u2193 Download WAV',
    'js.feedback.link':   '\u270e Provide feedback',
    'js.err.empty':       'Please enter some text first.',
    'js.err.transcribe':  'Transcription failed.',
    'js.err.translate':   'Translation failed.',
    'js.err.samelang':    'Source and target language are the same.',
    'js.rec.counting':    'Recording\u2026',
    'js.rec.done':        'Recording complete.',
    'js.rec.nomic':       'Could not access microphone: ',
  },
  gv: {
    // Manx (Gaelg) translations: intentionally empty until verified, professional
    // translations are added here. Until then every key falls back to English
    // (see setLang / t()), so users never see incorrect machine-translated text.
  }
};

function t(key) { return T[currentLang]?.[key] ?? T.en[key] ?? key; }

function setLang(lang) {
  currentLang = lang;
  // innerHTML elements
  // Any key missing in the target locale falls back to English, so users never
  // see untranslated/incorrect Manx. (Only human-verified translations appear in T.gv — ADR 0002.)
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const v = T[lang]?.[el.dataset.i18n] ?? T.en?.[el.dataset.i18n];
    if (v !== undefined) el.innerHTML = v;
  });
  // placeholder attributes
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const v = T[lang]?.[el.dataset.i18nPlaceholder] ?? T.en?.[el.dataset.i18nPlaceholder];
    if (v !== undefined) el.placeholder = v;
  });
  // data-label / data-loading (CSS content: attr(...))
  document.querySelectorAll('[data-i18n-label]').forEach(el => {
    const v = T[lang]?.[el.dataset.i18nLabel] ?? T.en?.[el.dataset.i18nLabel];
    if (v !== undefined) el.dataset.label = v;
  });
  document.querySelectorAll('[data-i18n-loading]').forEach(el => {
    const v = T[lang]?.[el.dataset.i18nLoading] ?? T.en?.[el.dataset.i18nLoading];
    if (v !== undefined) el.dataset.loading = v;
  });
  document.querySelectorAll('.lang-flag').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
  document.documentElement.lang = lang;
  try { localStorage.setItem('gaelg-lang', lang); } catch(e) {}
}

// Restore saved language preference
(function() {
  let saved; try { saved = localStorage.getItem('gaelg-lang'); } catch(e) {}
  if (saved && T[saved]) setLang(saved);
})();

async function withSpin(fn) {
  return await fn();
}

const splash = document.getElementById('splash');
const siteHeader = document.querySelector('.site-header');

const VALID_TABS = ['speak','listen','translate','timestamp','about','blog','feedback'];

// UI only — no history change
function showTab(name) {
  layHeroRunway();
  setHeroProgress(1);
  splash.classList.add('collapsed');
  siteHeader.classList.remove('nav-open');
  document.body.classList.remove('at-home');
  document.querySelectorAll('.nav-tab[data-tab]').forEach(b=>b.classList.toggle('active', b.dataset.tab===name));
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.toggle('active', p.id==='tab-'+name));
  window.scrollTo({top:homeTop(), behavior:'instant'});
}
function showHome() {
  layHeroRunway();
  setHeroProgress(0);
  splash.classList.remove('collapsed');
  siteHeader.classList.remove('nav-open');
  document.body.classList.add('at-home');
  // Home scrolls onto About: the About panel is the content that sits beneath
  // the hero, so it is already in place when the hero slides away.
  document.querySelectorAll('.nav-tab[data-tab]').forEach(b=>b.classList.toggle('active', b.dataset.tab==='about'));
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.toggle('active', p.id==='tab-about'));
  window.scrollTo({top:0, behavior:'instant'});
}

// ── Home ⇄ About scroll transition ────────────────────────────────────
// Once the hero itself reaches its bottom, further scrolling lifts it. A mouse wheel
// plays the whole transition; a touchscreen or trackpad drags it, and it completes on
// release. The same progress value runs backwards from the top of About.
let heroProgress = 0;
const HERO_TRANSITION_MS = 550;
let heroTransitioning = false, heroTransitionTimer = null;
function heroTravel() { return Math.max(0, splash.clientHeight - siteHeader.getBoundingClientRect().height); }
function setHeroProgress(value, animate = false, duration = HERO_TRANSITION_MS, easing = 'cubic-bezier(0.4,0,0.2,1)') {
  const nextProgress = Math.max(0, Math.min(1, value));
  const shouldAnimate = animate && nextProgress !== heroProgress;
  clearTimeout(heroTransitionTimer);
  heroTransitioning = shouldAnimate;
  splash.style.visibility = nextProgress < 1 || shouldAnimate ? 'visible' : 'hidden';
  document.documentElement.classList.toggle('hero-transition-enabled', shouldAnimate);
  if (shouldAnimate) {
    document.documentElement.style.setProperty('--hero-duration', `${duration}ms`);
    document.documentElement.style.setProperty('--hero-easing', easing);
    heroTransitionTimer = setTimeout(() => {
      heroTransitioning = false;
      if (heroProgress >= 1) splash.style.visibility = 'hidden';
      document.documentElement.classList.remove('hero-transition-enabled');
      siteHeader.querySelectorAll('.site-nav, .hamburger').forEach(element => {
        element.style.pointerEvents = heroProgress >= 1 ? '' : 'none';
        if (heroProgress === 0) element.style.visibility = 'hidden';
      });
    }, duration + 50);
  }
  heroProgress = nextProgress;
  document.documentElement.style.setProperty('--hero-progress', heroProgress);
  document.documentElement.style.setProperty('--hero-shadow-white', heroProgress * 0.06);
  document.documentElement.style.setProperty('--hero-shadow-black', heroProgress * 0.12);
  splash.style.setProperty('--hero-offset', `${-heroTravel() * heroProgress}px`);
  splash.classList.toggle('collapsed', heroProgress >= 1);
  document.body.classList.toggle('at-home', heroProgress < 1);
  document.documentElement.classList.toggle('hero-partway', heroPartway());
  siteHeader.querySelectorAll('.site-nav, .hamburger').forEach(element => {
    element.style.visibility = heroProgress > 0 || heroTransitioning ? 'visible' : 'hidden';
    element.style.pointerEvents = heroProgress >= 1 && !heroTransitioning ? '' : 'none';
  });
  if (heroProgress >= 1) siteHeader.classList.remove('nav-open');
}
let heroTravelWas = heroTravel();
window.addEventListener('resize', () => {
  splash.style.setProperty('--hero-offset', `${-heroTravel() * heroProgress}px`);
  if (heroProgress < 1) movePageWithHero();
  else if (onRunway()) window.scrollBy({top:heroTravel() - heroTravelWas, behavior:'instant'}); // same place in Home
  heroTravelWas = heroTravel();
});

// Browsers only say when fingers leave a trackpad (scrollend) if they did the scrolling
// themselves. So where the main pointer is a mouse or trackpad, the page has a runway: scrolling
// from 0 to heroTravel() lifts the hero, and Home starts after it. Tabs with a hash have none.
const HERO_RUNWAY = matchMedia('(pointer: fine)').matches && 'onscrollend' in window
  && !!document.querySelector('.hero-runway');  // missing from an index.html cached before it existed
function onRunway() { return document.documentElement.classList.contains('has-runway'); }
function homeTop() { return onRunway() ? heroTravel() : 0; }
function layHeroRunway() {
  releasePage();
  document.documentElement.classList.toggle('has-runway', HERO_RUNWAY && !location.hash);
}
function movePageWithHero() {
  if (onRunway()) window.scrollTo({top:heroProgress * heroTravel(), behavior:'instant'});
}
// Keep the page still until the transition is over and the trackpad's momentum has died away.
// Quiet is counted in ticks, not time: after a stall, timers can run before the wheel events queued behind them.
let heroQuietTicks = 0;
let heroHoldTimer = null, heroWheelTime = -Infinity;
let heroWheel = null;                           // the last wheel event: {trackpad, coasting, stream}
function holdPage() {
  if (!onRunway()) return;
  if (heroWheel) heroWheel.stream.swallow();
  document.documentElement.classList.add('hero-hold');
  movePageWithHero();
  clearInterval(heroHoldTimer);
  heroQuietTicks = 0;
  heroHoldTimer = setInterval(() => {
    if (!heroTransitioning && ++heroQuietTicks > 3) releasePage();
  }, 40);
}
function releasePage() {
  clearInterval(heroHoldTimer); heroHoldTimer = null;
  document.documentElement.classList.remove('hero-hold');
}
function heroAtBottom() { return splash.scrollTop + splash.clientHeight >= splash.scrollHeight - 2; }
function heroPartway() { return heroProgress > 0 && heroProgress < 1; }
// Would scrolling by delta move the hero, rather than the page?
function heroTakes(delta) {
  if (location.hash || !delta) return false;
  return heroPartway() || (delta > 0 ? heroProgress === 0 && heroAtBottom() : heroProgress === 1 && window.scrollY <= homeTop() + 1);
}

let heroDirection = 1, heroBacktrack = 0;       // which way a drag will complete
let heroSpeed = 0, heroDragTime = 0;            // px/ms
function trackHeroDrag(delta, time) {
  if (!heroPartway()) { heroDirection = Math.sign(delta); heroBacktrack = heroSpeed = 0; heroDragTime = time - 16; }
  // A few pixels the other way, as a finger lifts, isn't a change of mind.
  heroBacktrack = delta * heroDirection < 0 ? heroBacktrack + Math.abs(delta) : 0;
  if (heroBacktrack >= 6) { heroDirection = -heroDirection; heroBacktrack = 0; }
  heroSpeed = 0.6 * heroSpeed + 0.4 * Math.abs(delta) / Math.max(1, time - heroDragTime);
  heroDragTime = time;
}
function dragHero(delta, time) {
  trackHeroDrag(delta, time);
  setHeroProgress(heroProgress + delta / Math.max(1, heroTravel()));
  movePageWithHero();
}
function playHero(target, ...timing) {
  setHeroProgress(target, true, ...timing);
  holdPage();
}
// Finish a drag at about the speed it was moving.
function settleHero(direction = heroDirection) {
  if (!heroPartway() || heroTransitioning) return;
  const target = direction > 0 ? 1 : 0;
  const remaining = Math.abs(target - heroProgress) * heroTravel();
  const duration = Math.max(200, Math.min(HERO_TRANSITION_MS, 2.8 * remaining / Math.max(heroSpeed, 0.01)));
  playHero(target, Math.round(duration), 'cubic-bezier(0.22,0.61,0.36,1)');
}
// Never leave the hero stuck: until this browser has been seen to report a wheel's release, a long pause completes it.
let heroPauseTimer = null, heroReleaseSeen = false;
window.addEventListener('scroll', () => {
  if (!onRunway()) return;
  if (heroHoldTimer) {                          // a scroll already under way can land after the hold began
    if (Math.abs(window.scrollY - heroProgress * heroTravel()) >= 1) movePageWithHero();
    return;
  }
  const travel = heroTravel(), before = heroProgress;
  const delta = Math.min(window.scrollY, travel) - before * travel;
  if (Math.abs(delta) < 1) return;
  trackHeroDrag(delta, performance.now());
  setHeroProgress(window.scrollY >= travel - 1 ? 1 : window.scrollY / travel);
  const wheeling = heroWheel && performance.now() - heroWheelTime < 200;
  clearTimeout(heroPauseTimer);
  if (heroPartway()) {
    if (wheeling && (heroWheel.coasting || !heroWheel.trackpad)) settleHero();
    else if (!heroReleaseSeen) heroPauseTimer = setTimeout(() => settleHero(), 1500);
  }
  else if (wheeling && heroProgress === 1) holdPage();
}, {passive:true});
document.addEventListener('scrollend', () => {
  if (!onRunway() || heroTouchY !== null) return;
  if (heroPartway() && performance.now() - heroWheelTime < 1000) heroReleaseSeen = true;
  settleHero();
});

// Without scrollend (Safari before 26.2) a short pause has to stand in for the release.
const HERO_PAUSE_MS = 150;
import('/hero-gesture.js').then(({ WheelStream }) => {
  const stream = new WheelStream();
  window.addEventListener('wheel', e => {
    if (e.ctrlKey) return;                      // zoom
    const deltaMode = e.deltaMode;              // read first: Firefox then reports a mouse wheel in lines
    const delta = e.deltaY;
    if (!delta || (!heroPartway() && Math.abs(e.deltaX) > Math.abs(delta))) return;
    const { trackpad, coasting, swallowed } = stream.feed({ deltaMode, deltaY: delta, wheelDeltaY: e.wheelDeltaY, timeStamp: e.timeStamp, momentum: e.momentum });
    heroWheel = { trackpad, coasting, stream };
    heroWheelTime = performance.now();
    heroQuietTicks = 0;
    const claim = () => { if (e.cancelable) e.preventDefault(); };
    if (!location.hash && (heroTransitioning || (trackpad && swallowed))) return claim();
    if (heroHoldTimer) releasePage();
    if (!heroTakes(delta)) return;
    if (!trackpad) {
      claim();
      if (heroPartway()) settleHero(delta); else playHero(delta > 0 ? 1 : 0);
      return;
    }
    if (onRunway()) {                           // the browser scrolls; the scroll listener follows
      if (coasting && heroPartway()) settleHero();
      return;
    }
    claim();
    clearTimeout(heroPauseTimer);
    dragHero(delta, e.timeStamp);
    if (coasting) settleHero();
    if (heroPartway()) heroPauseTimer = setTimeout(() => settleHero(), HERO_PAUSE_MS);
    else stream.swallow();
  }, {passive:false});
});

const HERO_TOUCH_SLOP = 8;                      // px a tap may wander without moving the hero
let heroTouchY = null, heroTouchSlop = 0;
window.addEventListener('touchstart', e => {
  heroTouchY = e.touches.length === 1 ? e.touches[0].clientY : null;
  heroTouchSlop = 0;
}, {passive:true});
window.addEventListener('touchmove', e => {
  if (heroTouchY === null || (onRunway() && !e.cancelable)) return;
  const currentY = e.touches[0].clientY;
  const delta = heroTouchY - currentY;
  heroTouchY = currentY;
  const claim = () => { if (e.cancelable) e.preventDefault(); };
  if (!location.hash && heroTransitioning) return claim();
  if (!heroTakes(delta)) { heroTouchSlop = 0; return; }
  claim();
  if (!heroPartway()) {
    heroTouchSlop += Math.abs(delta);
    if (heroTouchSlop < HERO_TOUCH_SLOP) return;
  }
  dragHero(delta, e.timeStamp);
}, {passive:false});
function endHeroTouch(e) {
  if (e.touches.length) return;
  heroTouchY = null;
  settleHero();
}
window.addEventListener('touchend', endHeroTouch, {passive:true});
window.addEventListener('touchcancel', endHeroTouch, {passive:true});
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
  else { showTab('about'); }
}
function switchTab(name) { selectSplashTab(name); }
function goToContact() {
  selectSplashTab('about');
  setTimeout(() => { const el = document.querySelector('.about-contact-section'); if (el) el.scrollIntoView({behavior:'smooth', block:'center'}); }, 150);
}

// ── Blog (posts come from the personal Jekyll site's JSON Feed) ────────────
// The canonical blog is chris-sj-bartley.github.io. Its Jekyll build publishes a JSON
// Feed 1.1 document at https://chris-sj-bartley.github.io/blog.json (GitHub Pages sends
// permissive CORS, so we fetch it directly, client-side — no proxy). We render
// its items under #blog; #blog/<slug> shows a single post (slug derived from the
// item URL). content_html is already rendered by Jekyll and injected into our
// prose styling.
const blogListEl = document.getElementById('blogList');
const blogPostEl = document.getElementById('blogPost');
let blogIndexPromise = null;
const blogPostCache = {};

function blogEsc(s){ return String(s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function blogFmtDate(d){
  const ts = Date.parse(d);
  return isNaN(ts) ? (d || '') : new Date(ts).toLocaleDateString('en-GB', {year:'numeric', month:'long', day:'numeric'});
}
const BLOG_FEED_URL = 'https://chris-sj-bartley.github.io/blog.json';   // canonical blog (JSON Feed 1.1)
// JSON Feed items carry no slug; derive one from the post URL's last path segment.
function blogSlugFromUrl(u){
  try { const p = new URL(u).pathname.split('/').filter(Boolean); return p[p.length-1] || String(u); }
  catch(e){ return String(u); }
}
function loadBlogIndex(){
  if (blogIndexPromise) return blogIndexPromise;
  blogIndexPromise = fetch(BLOG_FEED_URL)
    .then(r=>{ if(!r.ok) throw 0; return r.json(); })
    .then(feed=>((feed && Array.isArray(feed.items)) ? feed.items : []).map(it=>({
      slug:    blogSlugFromUrl(it.url || it.id),
      title:   it.title,
      date:    it.date_published || it.date_modified,
      summary: it.summary,
      content: it.content_html || '',
      url:     it.url || it.id
    })).sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0)))
    .catch(err=>{ blogIndexPromise = null; throw err; });   // clear cache so a later visit can retry
  return blogIndexPromise;
}

function renderBlogList(){
  blogPostEl.style.display = 'none';
  blogListEl.style.display = '';
  blogListEl.innerHTML = `<p class="blog-empty">${blogEsc(t('blog.loading'))}</p>`;
  loadBlogIndex().then(list=>{
    blogListEl.innerHTML = list.length
      ? list.map(p=>`<button class="blog-card" data-slug="${blogEsc(p.slug)}"><div class="blog-card-date">${blogEsc(blogFmtDate(p.date))}</div><div class="blog-card-title">${blogEsc(p.title||p.slug)}</div></button>`).join('')
      : `<p class="blog-empty">${blogEsc(t('blog.empty'))}</p>`;
  }).catch(()=>{ blogListEl.innerHTML = `<p class="blog-empty">${blogEsc(t('blog.error'))}</p>`; });
}
function renderBlogPost(slug){
  blogListEl.style.display = 'none';
  blogPostEl.style.display = '';
  const back = `<button class="blog-back" onclick="location.hash='blog'">&larr; ${blogEsc(t('blog.back'))}</button>`;
  window.scrollTo(0,0);
  blogPostEl.innerHTML = back + `<p class="blog-empty">${blogEsc(t('blog.loading'))}</p>`;
  loadBlogIndex().then(list=>{
    const post = list.find(p=>p.slug === slug);
    if(!post){ blogPostEl.innerHTML = back + `<p class="blog-empty">${blogEsc(t('blog.notfound'))}</p>`; return; }
    // post.content is HTML already rendered by Jekyll on the canonical site;
    // it's first-party content, injected as-is into our own prose styling.
    const html = `<article class="blog-post"><div class="blog-post-date">${blogEsc(blogFmtDate(post.date))}</div><h1>${blogEsc(post.title||slug)}</h1><div class="blog-prose">${post.content||''}</div></article>`;
    blogPostEl.innerHTML = back + html;
    window.scrollTo(0,0);
  }).catch(()=>{ blogPostEl.innerHTML = back + `<p class="blog-empty">${blogEsc(t('blog.error'))}</p>`; });
}
function showBlogRoute(slug){ if(slug) renderBlogPost(slug); else renderBlogList(); }
if(blogListEl) blogListEl.addEventListener('click', e=>{
  const c = e.target.closest('.blog-card');
  if(c && c.dataset.slug) location.hash = 'blog/' + c.dataset.slug;
});

// Resolve the current hash to a view
function routeFromHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#\/?/,''));
  const slash = raw.indexOf('/');
  const seg = (slash === -1 ? raw : raw.slice(0, slash)).toLowerCase();
  const sub = slash === -1 ? '' : raw.slice(slash + 1);          // e.g. blog/<slug>
  if (seg === 'blog') { showTab('blog'); showBlogRoute(sub); }
  else if (VALID_TABS.includes(seg)) { showTab(seg); }
  else if (goingHome) { goingHome = false; showTab('about'); }
  else { showHome(); }
}

// Back / forward moves between tabs; deep link / refresh opens the right tab
window.addEventListener('hashchange', routeFromHash);
routeFromHash();

// ── Publications (rendered from a BibTeX file) ────────────────────────
(function(){
  const list = document.getElementById('pubList');
  if(!list) return;
  const esc = s => String(s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  function parseFields(s){
    const f={}; let i=0;
    while(i<s.length){
      while(i<s.length && /[\s,]/.test(s[i])) i++;
      let j=i; while(j<s.length && /[A-Za-z0-9_-]/.test(s[j])) j++;
      if(j===i) break;
      const name=s.slice(i,j).toLowerCase();
      let k=j; while(k<s.length && s[k]!=='=') k++;
      if(s[k]!=='=') break;
      k++; while(k<s.length && /\s/.test(s[k])) k++;
      let val='';
      if(s[k]==='{'){ let d=0,m=k; for(;m<s.length;m++){ if(s[m]==='{')d++; else if(s[m]==='}'){d--; if(d===0)break;} } val=s.slice(k+1,m); i=m+1; }
      else if(s[k]==='"'){ let m=k+1; while(m<s.length && s[m]!=='"') m++; val=s.slice(k+1,m); i=m+1; }
      else { let m=k; while(m<s.length && !/[,\n]/.test(s[m])) m++; val=s.slice(k,m); i=m; }
      f[name]=val.replace(/[{}]/g,'').replace(/\s+/g,' ').trim();
    }
    return f;
  }
  function parseBib(src){
    const out=[]; let i=0;
    while(i<src.length){
      if(src[i]!=='@'){ i++; continue; }
      let j=i+1; while(j<src.length && /[A-Za-z]/.test(src[j])) j++;
      const type=src.slice(i+1,j).toLowerCase();
      while(j<src.length && src[j]!=='{') j++;
      if(src[j]!=='{'){ i=j+1; continue; }
      let d=0,k=j,end=-1;
      for(;k<src.length;k++){ if(src[k]==='{')d++; else if(src[k]==='}'){d--; if(d===0){end=k;break;}} }
      if(end<0) break;
      const body=src.slice(j+1,end);
      const c=body.indexOf(',');
      out.push({type, fields:parseFields(body.slice(c+1))});
      i=end+1;
    }
    return out;
  }
  function fmt(e){
    const f=e.fields;
    const authors=(f.author||'').split(/\s+and\s+/).map(a=>a.trim()).filter(Boolean).map(esc).join(', ');
    const year=f.year?` (${esc(f.year)})`:'';
    const title=esc(f.title||'Untitled');
    let venue='';
    if(f.journal) venue=esc(f.journal);
    else if(f.booktitle) venue=esc(f.booktitle);
    else if((f.archiveprefix||'').toLowerCase()==='arxiv' && f.eprint) venue='arXiv:'+esc(f.eprint);
    else if(f.publisher) venue=esc(f.publisher);
    else if(f.howpublished) venue=esc(f.howpublished);
    const url=f.url || (f.doi?('https://doi.org/'+f.doi):'');
    const label=/arxiv/i.test(url)?'View on arXiv':/isca-archive/i.test(url)?'View on ISCA Archive':(/doi\.org/i.test(url)?'DOI':'Read');
    const link=url?`<a class="pub-link" href="${esc(url)}" target="_blank" rel="noopener">${label} ↗</a>`:'';
    return `<li class="pub-item">${authors}${year}. <em>${title}</em>.${venue?' '+venue+'.':''}${link?'<br>'+link:''}</li>`;
  }
  fetch('/static/publications.bib').then(r=>{ if(!r.ok) throw 0; return r.text(); })
    .then(src=>{ const e=parseBib(src); list.innerHTML = e.length ? e.map(fmt).join('') : '<li class="pub-item" style="color:#a09585;">No publications yet.</li>'; })
    .catch(()=>{ list.innerHTML='<li class="pub-item" style="color:#a09585;">Publications could not be loaded.</li>'; });
})();

const textInput=document.getElementById('textInput'), charCount=document.getElementById('charCount');
const synthBtn=document.getElementById('synthBtn'), resultCard=document.getElementById('resultCard');
const resultLabel=document.getElementById('resultLabel'), resultBody=document.getElementById('resultBody');

textInput.addEventListener('input',()=>{
  const n=textInput.value.length;
  charCount.textContent=`${n} / ${MAX_CHARS}`;
  charCount.classList.toggle('warn',n>MAX_CHARS*0.9);
});

const translateInputEl=document.getElementById('translateInput'), translateCharCount=document.getElementById('translateCharCount');
translateInputEl.addEventListener('input',()=>{
  const n=translateInputEl.value.length;
  translateCharCount.textContent=`${n} / ${MAX_CHARS}`;
  translateCharCount.classList.toggle('warn',n>MAX_CHARS*0.9);
});

function showInlineToolError(element, message) {
  element.textContent = `⚠ ${message}`;
  element.style.color = 'var(--warn)';
  element.style.fontStyle = 'normal';
}
function clearInlineToolError(element) {
  element.style.color = '';
  element.style.fontStyle = '';
}

const speedSlider=document.getElementById('speedSlider'), speedVal=document.getElementById('speedVal');
const SPEED_SETTINGS = [
  {label:'Slowest', percent:50},
  {label:'Slow', percent:75},
  {label:'Default', percent:110},
  {label:'Fast', percent:130},
  {label:'Fastest', percent:150},
];
function selectedSpeed() { return SPEED_SETTINGS[Number(speedSlider?.value) || 0] || SPEED_SETTINGS[2]; }
function updateSpeedDisplay() {
  const {label, percent} = selectedSpeed();
  speedVal.textContent = `${label} · ${percent}%`;
  speedSlider.setAttribute('aria-valuetext', `${label}, ${percent}%`);
}
if(speedSlider) speedSlider.addEventListener('input', updateSpeedDisplay);

synthBtn.addEventListener('click', async () => {
  const text = textInput.value.trim();
  if (!text) { flashErr(t('js.err.empty')); return; }
  setLoading(synthBtn, true);
  hideResult();
  await withSpin(async () => {
    try {
      const speed = speedSlider ? selectedSpeed().percent/100 : 1.1;
      let payload = {text, speed};
      const releaseCheck = await fetch(`${API_BASE}/orry/normaliser/normalise.mjs`);
      if (releaseCheck.ok) {
        const {encodeOrryText} = await import('/orry-bilingual.js');
        payload = {...payload, ...await encodeOrryText(text)};
      } else if (releaseCheck.status !== 503 && releaseCheck.status !== 404) {
        throw new Error('The Orry normaliser could not be loaded.');
      }
      const res = await fetch(`${API_BASE}/synthesize`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)});
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Synthesis failed.');
      showAudio(data.audio_url, data.filename);
    } catch(err) { showError(err.message || 'An unexpected error occurred.'); }
  });
  setLoading(synthBtn, false);
});

function showAudio(url,filename) {
  resultCard.className='result-card visible'; resultCard.style.display=''; resultLabel.textContent=t('js.lbl.output');
  const audioUrl=`${API_BASE}${url}`;
  resultBody.innerHTML=`
    <div class="waveform-wrap" id="playerWrap">
      <button id="playPauseBtn" style="background:none;border:none;cursor:pointer;color:var(--orange-mid);font-size:1.3rem;flex-shrink:0;padding:0 0.25rem;" title="Play / Pause">▶</button>
      <span id="curTime" style="font-family:var(--mono);font-size:0.67rem;color:#a09585;min-width:3em;">0:00</span>
      <input id="seekBar" type="range" min="0" max="100" value="0" step="0.1"
        style="flex:1;accent-color:var(--orange-mid);cursor:pointer;height:4px;" />
      <span id="durTime" style="font-family:var(--mono);font-size:0.67rem;color:#a09585;min-width:3em;text-align:right;">—</span>
    </div>
    <div class="audio-actions">
      <span class="audio-meta">${escHtml(filename)}</span>
      <span style="display:inline-flex;align-items:center;gap:1rem;">
        <a class="fb-link" href="#feedback" onclick="goToFeedback('Speak (text-to-speech)');return false;">${t('js.feedback.link')}</a>
        <a class="dl-btn" href="${audioUrl}" download="${escHtml(filename)}">${t('js.download')}</a>
      </span>
    </div>`;
  const audio = new Audio(audioUrl);
  const playBtn = document.getElementById('playPauseBtn');
  const seekBar = document.getElementById('seekBar');
  const curTime = document.getElementById('curTime');
  const durTime = document.getElementById('durTime');
  function fmt(s) { return `${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`; }
  audio.addEventListener('loadedmetadata', () => { durTime.textContent = fmt(audio.duration); });
  audio.addEventListener('timeupdate', () => {
    curTime.textContent = fmt(audio.currentTime);
    if (audio.duration) seekBar.value = (audio.currentTime / audio.duration) * 100;
  });
  audio.addEventListener('ended', () => { playBtn.textContent = '▶'; seekBar.value = 0; });
  playBtn.addEventListener('click', () => {
    if (audio.paused) { audio.play(); playBtn.textContent = '⏸'; }
    else { audio.pause(); playBtn.textContent = '▶'; }
  });
  seekBar.addEventListener('input', () => { audio.currentTime = (seekBar.value / 100) * audio.duration; });
  revealResult(resultCard);
}
function hideResult() { resultCard.className='result-card'; resultCard.style.display='none'; }
function renderToolError(card, body, message, {html=false, label}={}) {
  card.className='result-card visible error';
  card.style.display='';
  if (label) card.querySelector('.tr-title')?.replaceChildren(document.createTextNode(label));
  body.innerHTML = html ? message : `<div class="error-msg">⚠ ${escHtml(String(message))}</div>`;
  revealResult(card);
}
function showError(msg) { renderToolError(resultCard, resultBody, msg, {label:t('js.lbl.error')}); }

// On short/wide viewports the result card renders below the fold and users miss
// it — bring it into view and move focus there whenever output (or an error) lands.
function revealResult(el) {
  if (!el) return;
  requestAnimationFrame(() => {
    el.scrollIntoView({behavior:'smooth', block:'nearest'});
    try { el.focus({preventScroll:true}); } catch(e) {}
  });
}
function flashErr(msg) { showError(msg); resultCard.style.display='block'; }

// ── Listen: file input + drag-and-drop ────────────────────────────────
let asrFile = null;
const uploadZone = document.getElementById('uploadZone');
const audioFileInput = document.getElementById('audioFile');
const selectedFileName = document.getElementById('selectedFileName');
const recordBtn = document.getElementById('recordBtn');
const recordStatus = document.getElementById('recordStatus');

function checkDurationAndSet(f, cb) {
  const url = URL.createObjectURL(f);
  const tmp = new Audio(url);
  tmp.addEventListener('loadedmetadata', () => {
    URL.revokeObjectURL(url);
    if (tmp.duration > 30) {
      // Show error in upload zone
      const rc = document.getElementById('transcribeResult'), rb = document.getElementById('transcribeBody');
      renderToolError(rc, rb, `Audio cannot be longer than 30 seconds (this file is ${Math.round(tmp.duration)}s).`);
      clearAsrFile();
      if (cb) cb(false);
    } else {
      setAsrFile(f);
      if (cb) cb(true);
    }
  });
  // Fallback: if metadata never loads (some formats), accept the file
  tmp.addEventListener('error', () => { URL.revokeObjectURL(url); setAsrFile(f); if (cb) cb(true); });
}

function setAsrFile(f) {
  asrFile = f;
  document.getElementById('selectedFileName').textContent = f.name;
  document.getElementById('uzPrompt').style.display = 'none';
  const sel = document.getElementById('uzSelected');
  sel.style.display = 'flex';
  recordStatus.textContent = '';
}
function clearAsrFile() {
  asrFile = null;
  document.getElementById('selectedFileName').textContent = '';
  document.getElementById('uzPrompt').style.display = 'flex';
  document.getElementById('uzSelected').style.display = 'none';
  audioFileInput.value = '';
}

uploadZone.addEventListener('click', (e) => {
  if (asrFile) return;  // file already selected; remove button handles clearing
  audioFileInput.click();
});
document.addEventListener('click', (e) => {
});
document.getElementById('clearFileBtn').addEventListener('click', () => {
  clearAsrFile();
  recordStatus.textContent = '';
});
audioFileInput.addEventListener('change', () => {
  const f = audioFileInput.files[0];
  if (!f) return;
  checkDurationAndSet(f);
});
uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.style.borderColor='var(--orange-mid)'; });
uploadZone.addEventListener('dragleave', () => { uploadZone.style.borderColor=''; });
uploadZone.addEventListener('drop', e => { e.preventDefault(); uploadZone.style.borderColor=''; const f=e.dataTransfer.files[0]; if(f) checkDurationAndSet(f); });

function setRecording(on) {
  recordBtn.classList.toggle('loading', on);
  recordBtn.classList.toggle('recording', on);
}

recordBtn.addEventListener('click', () => { asrFile = null; clearAsrFile(); });
createMicrophoneRecorder(recordBtn, {
  onRecorded(file) {
    setRecording(false);
    checkDurationAndSet(file, ok => { if (!ok) recordStatus.textContent = ''; });
  },
  onStatus(seconds) {
    const left = 30 - seconds;
    recordStatus.textContent = left > 0 ? `${t('js.rec.counting')} (${left}s)` : t('js.rec.done');
  },
  onError(error) {
    setRecording(false);
    if (!navigator.mediaDevices?.getUserMedia) recordStatus.textContent = 'Recording requires HTTPS — please upload a file instead.';
    else if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') recordStatus.textContent = 'Microphone permission denied. Please allow access in your browser.';
    else recordStatus.textContent = t('js.rec.nomic') + error.message;
  }
});

// ── Listen: transcribe ────────────────────────────────────────────────
document.getElementById('transcribeBtn').addEventListener('click', async () => {
  const rc = document.getElementById('transcribeResult'), rb = document.getElementById('transcribeBody');
  if (!asrFile) {
    renderToolError(rc, rb, 'Please select or record an audio file first.');
    return;
  }
  setLoading(document.getElementById('transcribeBtn'), true);
  rc.className='result-card'; rc.style.display='none';
  await withSpin(async () => {
    try {
      const form = new FormData();
      form.append('file', asrFile, asrFile.name);
      const res = await fetch(`${API_BASE}/transcribe`, { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || t('js.err.transcribe'));
      rc.className='result-card visible'; rc.style.display='';
      rb.innerHTML=`<button type="button" id="copyTranscript" class="copy-btn" title="Copy text"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg></button><p style="font-family:var(--sans);font-size:1rem;font-weight:300;line-height:1.7;padding-right:1.8rem;">${escHtml(data.transcript)}</p><div style="margin-top:0.9rem;text-align:right;"><a class="fb-link" href="#feedback" onclick="goToFeedback('Listen (speech recognition)');return false;">${t('js.feedback.link')}</a></div>`;
      const copyBtn=document.getElementById('copyTranscript');
      copyBtn.addEventListener('click',()=>{ navigator.clipboard.writeText(data.transcript).then(()=>{ copyBtn.classList.add('copied'); setTimeout(()=>copyBtn.classList.remove('copied'),1200); }).catch(()=>{}); });
      revealResult(rc);
    } catch(err) {
      renderToolError(rc, rb, err.message || t('js.err.transcribe'));
    }
  });
  setLoading(document.getElementById('transcribeBtn'), false);
});

document.getElementById('langSwap').addEventListener('click',()=>{
  const s=document.getElementById('srcLang'),t=document.getElementById('tgtLang');
  [s.value,t.value]=[t.value,s.value];
  const n={'gv':'Manx','en':'English'};
  document.getElementById('srcDisplay').textContent=n[s.value];
  document.getElementById('tgtDisplay').textContent=n[t.value];
  document.getElementById('translateInput').value='';
  document.getElementById('translateOutput').textContent='';
  document.getElementById('translateSpeakBtn').style.display='none';
  document.getElementById('translateDisclaimer').style.display='none';
  const tmic=document.getElementById('translateMicBtn');
  tmic.style.display='block';
  tmic.title=s.value==='gv'?'Record Manx speech':'Record English speech';
});

document.getElementById('translateBtn').addEventListener('click', async () => {
  const btn = document.getElementById('translateBtn');
  const srcLang = document.getElementById('srcLang').value;
  const tgtLang = document.getElementById('tgtLang').value;
  const text = document.getElementById('translateInput').value.trim();
  const out = document.getElementById('translateOutput');

  if (!text) { showInlineToolError(out, t('js.err.empty')); return; }
  if (srcLang === tgtLang) { showInlineToolError(out, t('js.err.samelang')); return; }

  const direction = srcLang === 'gv' ? 'gv2en' : 'en2gv';
  setLoading(btn, true);
  out.textContent = '\u2026';
  clearInlineToolError(out);

  await withSpin(async () => {
    try {
      const res = await fetch(`${API_BASE}/translate`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({text, direction}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || t('js.err.translate'));
      out.textContent = data.translation;
      const tgtLangVal = document.getElementById('tgtLang').value;
      document.getElementById('translateSpeakBtn').style.display = tgtLangVal === 'gv' ? 'block' : 'none';
      document.getElementById('translateDisclaimer').style.display = 'block';
    } catch(err) {
      showInlineToolError(out, err.message || t('js.err.translate'));
      document.getElementById('translateDisclaimer').style.display = 'none';
    }
  });
  setLoading(btn, false);
});

// ── Translate: speak output ─────────────────────────────────────────────────
document.getElementById('translateSpeakBtn').addEventListener('click', async () => {
  const spkBtn = document.getElementById('translateSpeakBtn');
  const text = document.getElementById('translateOutput').textContent.trim();
  if (!text) return;
  spkBtn.style.opacity='0.4'; spkBtn.disabled = true;
  try {
    const res = await fetch(`${API_BASE}/synthesize`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({text})});
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || 'Synthesis failed.');
    new Audio(`${API_BASE}${data.audio_url}`).play();
  } catch(err) { spkBtn.style.opacity='1'; spkBtn.disabled = false; return; }
  spkBtn.style.opacity='1'; spkBtn.disabled = false;
});

// ── Translate: mic record → transcribe → fill input ─────────────────────────
createMicrophoneRecorder(document.getElementById('translateMicBtn'), {
  onState(recording) {
    const button = document.getElementById('translateMicBtn');
    button.innerHTML = recording
      ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 6h12v12H6z"/></svg>'
      : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zM17.91 11c-.49 0-.9.36-.98.85C16.52 14.2 14.47 16 12 16s-4.52-1.8-4.93-4.15c-.08-.49-.49-.85-.98-.85-.61 0-1.09.54-1 1.14.49 3 2.89 5.35 5.91 5.78V20c0 .55.45 1 1 1s1-.45 1-1v-2.08c3.02-.43 5.42-2.78 5.91-5.78.1-.6-.39-1.14-1-1.14z"/></svg>';
  },
  async onRecorded(file) {
    const form = new FormData();
    form.append('file', file);
    const source = document.getElementById('srcLang').value;
    const endpoint = source === 'gv' ? '/transcribe' : '/transcribe_en';
    const response = await fetch(`${API_BASE}${endpoint}`, {method: 'POST', body: form});
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || t('js.err.transcribe'));
    document.getElementById('translateInput').value = data.transcript;
    if (data.transcript) document.getElementById('translateBtn').click();
  },
  onError(error) {
    showInlineToolError(document.getElementById('translateOutput'), error.message || t('js.err.transcribe'));
    document.getElementById('translateDisclaimer').style.display = 'none';
    document.getElementById('translateSpeakBtn').style.display = 'none';
  }
});

// ── Feedback form ─────────────────────────────────────────────────────
function goToFeedback(topic) {
  selectSplashTab('feedback');
  if (topic) { const s=document.getElementById('feedbackTopic'); if (s) s.value=topic; }
}
(function(){
  const input=document.getElementById('feedbackInput'), count=document.getElementById('feedbackCharCount');
  const btn=document.getElementById('feedbackBtn'), rc=document.getElementById('feedbackResult'), rb=document.getElementById('feedbackResultBody');
  input.addEventListener('input',()=>{ count.textContent=`${input.value.length} / 4000`; count.classList.toggle('warn',input.value.length>3600); });
  btn.addEventListener('click', async ()=>{
    const message=input.value.trim();
    if(!message){ renderToolError(rc, rb, t('js.feedback.empty')); return; }
    setLoading(btn,true);
    rc.className='result-card'; rc.style.display='none';
    try {
      const res=await fetch(`${API_BASE}/feedback`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message, topic:document.getElementById('feedbackTopic').value, website:document.getElementById('feedbackWebsite').value})});
      const data=await res.json();
      if(!res.ok) throw new Error(data.detail||t('js.feedback.fail'));
      input.value=''; count.textContent='0 / 4000'; count.classList.remove('warn');
      rc.className='result-card visible'; rc.style.display='';
      rb.innerHTML=`<p style="font-size:0.97rem;font-weight:300;line-height:1.7;">✅ ${t('js.feedback.sent')}</p>`;
    } catch(err) {
      renderToolError(rc, rb, err.message||t('js.feedback.fail'));
    }
    setLoading(btn,false);
    revealResult(rc);
  });
})();

function setLoading(btn,on) { btn.disabled=on; btn.classList.toggle('loading',on); }

function escHtml(s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

// ── Timestamp: forced alignment (async job + polling) ─────────────────
(function(){
  const fileInput  = document.getElementById('tsAudioFile');
  const uploadZone = document.getElementById('tsUploadZone');
  const iconBtn    = document.getElementById('tsUploadIconBtn');
  const fileNameEl = document.getElementById('tsFileName');
  const clearBtn   = document.getElementById('tsClearFile');
  const transcriptEl = document.getElementById('tsTranscript');
  const modeEl     = document.getElementById('tsMode');
  const submitBtn  = document.getElementById('tsSubmitBtn');
  const rc = document.getElementById('tsResult');
  const rb = document.getElementById('tsBody');
  if (!submitBtn) return;  // panel not present

  const DEFAULT_NAME = 'Choose or drop an audio file…';
  // Only one detail level is aligned per job, so the words_/phrases_ prefix is
  // never ambiguous within a single result set — the extension alone identifies it.
  const FORMAT_LABELS = {
    words_csv: 'CSV', words_srt: 'SRT', words_txt: 'TXT',
    phrases_csv: 'CSV', phrases_srt: 'SRT', phrases_txt: 'TXT',
    ctm: 'CTM',
  };
  let tsFile = null, pollTimer = null;

  function setFile(f){
    if (!f) return;
    tsFile = f;
    fileNameEl.textContent = f.name;
    fileNameEl.style.color = 'var(--orange-mid)';
    clearBtn.style.display = '';
  }
  function clearFile(){
    tsFile = null; fileInput.value = '';
    fileNameEl.textContent = DEFAULT_NAME;
    fileNameEl.style.color = '#a09585';
    clearBtn.style.display = 'none';
  }
  function showResult(html, isError){
    if (isError) { renderToolError(rc, rb, html, {html:true}); return; }
    rc.className = 'result-card visible' + (isError ? ' error' : '');
    rc.style.display = '';
    rb.innerHTML = html;
    revealResult(rc);
  }
  function stopPolling(){ if (pollTimer){ clearInterval(pollTimer); pollTimer = null; } }

  iconBtn.addEventListener('click', e => { e.stopPropagation(); fileInput.click(); });
  uploadZone.addEventListener('click', () => fileInput.click());
  clearBtn.addEventListener('click', e => { e.stopPropagation(); clearFile(); });
  fileInput.addEventListener('change', () => setFile(fileInput.files[0]));
  uploadZone.addEventListener('dragover', e => { e.preventDefault(); uploadZone.style.borderColor = 'var(--orange-mid)'; });
  uploadZone.addEventListener('dragleave', () => { uploadZone.style.borderColor = ''; });
  uploadZone.addEventListener('drop', e => { e.preventDefault(); uploadZone.style.borderColor = ''; if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); });

  function renderProgress(status){
    let msg;
    if (status.status === 'queued'){
      const pos = status.queue_position || 0;
      msg = pos > 0 ? `Queued — ${pos} job${pos>1?'s':''} ahead of yours…` : 'Queued…';
    } else {
      msg = 'Aligning your recording… this can take a few minutes for long audio. You can leave this tab open.';
    }
    showResult(`<div style="display:flex;align-items:center;gap:0.8rem;"><span class="spinner" style="display:inline-block;position:static;"></span><span style="font-family:var(--sans);font-size:0.95rem;font-weight:300;">${escHtml(msg)}</span></div>`, false);
  }

  function renderDone(id, results){
    const links = results.map(k =>
      `<a class="ts-dl" href="${API_BASE}/timestamp/${id}/result?format=${k}" download style="display:inline-block;border:1.5px solid var(--orange-rule);border-radius:8px;padding:0.5rem 0.9rem;font-family:var(--mono);font-size:0.72rem;color:var(--orange-mid);text-decoration:none;transition:background 0.18s,border-color 0.18s;" onmouseover="this.style.background='var(--orange-pale)';this.style.borderColor='var(--orange-mid)';" onmouseout="this.style.background='';this.style.borderColor='var(--orange-rule)';">↓ ${escHtml(FORMAT_LABELS[k]||k)}</a>`
    ).join('');
    showResult(
      `<p style="font-family:var(--sans);font-size:1rem;font-weight:300;line-height:1.6;margin-bottom:0.9rem;">Alignment complete. Download your timestamps:</p>`+
      `<div style="display:flex;flex-wrap:wrap;gap:0.55rem;">${links}</div>`+
      `<p style="font-family:var(--sans);font-size:0.8rem;font-weight:300;color:#8a6040;line-height:1.55;margin-top:1rem;">CSV rows carry a <em>status</em> column (aligned / interpolated / unaligned). SRT files are subtitles; TXT files are Audacity label tracks. Files are kept for 24 hours.</p>`+
      `<div style="margin-top:0.9rem;text-align:right;"><a class="fb-link" href="#feedback" onclick="goToFeedback('Timestamp (forced alignment)');return false;">${t('js.feedback.link')}</a></div>`,
      false
    );
  }

  async function poll(id){
    try {
      const res = await fetch(`${API_BASE}/timestamp/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Could not check job status.');
      if (data.status === 'queued' || data.status === 'running'){
        renderProgress(data);
        return;
      }
      stopPolling();
      setLoading(submitBtn, false);
      if (data.status === 'done'){
        renderDone(id, data.results || []);
      } else {
        showResult(`<div class="error-msg">⚠ ${escHtml(data.error || 'Alignment failed. Please try again.')}</div>`, true);
      }
    } catch(err){
      stopPolling();
      setLoading(submitBtn, false);
      showResult(`<div class="error-msg">⚠ ${escHtml(err.message || 'Lost contact with the server.')}</div>`, true);
    }
  }

  submitBtn.addEventListener('click', async () => {
    if (!tsFile){
      showResult(`<div class="error-msg">⚠ Please choose an audio file first.</div>`, true);
      return;
    }
    if (!transcriptEl.value.trim()){
      showResult(`<div class="error-msg">⚠ Please paste the transcript of the recording.</div>`, true);
      return;
    }
    stopPolling();
    setLoading(submitBtn, true);
    showResult(`<div style="display:flex;align-items:center;gap:0.8rem;"><span class="spinner" style="display:inline-block;position:static;"></span><span style="font-family:var(--sans);font-size:0.95rem;font-weight:300;">Uploading…</span></div>`, false);
    try {
      const form = new FormData();
      form.append('audio', tsFile, tsFile.name);
      form.append('transcript', transcriptEl.value);
      form.append('mode', modeEl.value);
      form.append('formats', 'csv,srt,txt');
      const res = await fetch(`${API_BASE}/timestamp`, { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Upload failed.');
      renderProgress(data);
      pollTimer = setInterval(() => poll(data.job_id), 3000);
    } catch(err){
      setLoading(submitBtn, false);
      showResult(`<div class="error-msg">⚠ ${escHtml(err.message || 'Upload failed.')}</div>`, true);
    }
  });
})();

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
