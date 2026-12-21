// Speak (text-to-speech) and the shared result card it renders into. Loaded as a classic script in order from index.html: globals are shared across files.
const textInput=document.getElementById('textInput'), charCount=document.getElementById('charCount');
const synthBtn=document.getElementById('synthBtn'), resultCard=document.getElementById('resultCard');
const resultLabel=document.getElementById('resultLabel'), resultBody=document.getElementById('resultBody');

textInput.addEventListener('input',()=>{
  const n=textInput.value.length;
  charCount.textContent=`${n} / ${MAX_CHARS}`;
  charCount.classList.toggle('warn',n>MAX_CHARS*0.9);
});

const speedSlider=document.getElementById('speedSlider'), speedVal=document.getElementById('speedVal');
if(speedSlider) speedSlider.addEventListener('input',()=>{ speedVal.textContent=speedSlider.value+'%'; });

synthBtn.addEventListener('click', async () => {
  const text = textInput.value.trim();
  if (!text) { flashErr(t('js.err.empty')); return; }
  setLoading(synthBtn, true);
  hideResult();
  await withSpin(async () => {
    try {
      const speed = speedSlider ? (+speedSlider.value)/100 : 1.0;
      const res = await fetch(`${API_BASE}/synthesize`, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({text, speed})});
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
function showError(msg) { resultCard.className='result-card visible error'; resultCard.style.display=''; resultLabel.textContent=t('js.lbl.error'); resultBody.innerHTML=`<div class="error-msg">⚠ ${msg}</div>`; revealResult(resultCard); }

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
