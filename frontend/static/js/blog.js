// Blog: list and posts from the canonical JSON Feed. Loaded as a classic script in order from index.html: globals are shared across files.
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
