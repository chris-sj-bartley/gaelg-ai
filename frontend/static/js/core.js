// Shared constants and helpers: API base, audio recording, buttons, escaping. Loaded as a classic script in order from index.html: globals are shared across files.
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

function setLoading(btn,on) { btn.disabled=on; btn.classList.toggle('loading',on); }

function escHtml(s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
