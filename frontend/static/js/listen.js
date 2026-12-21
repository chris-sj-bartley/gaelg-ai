// Listen (speech-to-text): upload, record, transcribe. Loaded as a classic script in order from index.html: globals are shared across files.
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
      rc.className='result-card visible error'; rc.style.display='';
      rb.innerHTML='<div class="error-msg">⚠ Audio cannot be longer than 30 seconds (this file is ' + Math.round(tmp.duration) + 's).</div>';
      revealResult(rc);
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

// ── Listen: microphone recording ──────────────────────────────────────
let mediaRecorder = null, recordedChunks = [];

function setRecording(on) {
  recordBtn.classList.toggle('loading', on);
  recordBtn.classList.toggle('recording', on);
}

recordBtn.addEventListener('click', async () => {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia(AUDIO_CONSTRAINTS);
    recordedChunks = [];
    mediaRecorder = newRecorder(stream);
    mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      setRecording(false);
      const f = recFile(mediaRecorder, recordedChunks);
      checkDurationAndSet(f, (ok) => {
        if (!ok) recordStatus.textContent = '';
      });
    };
    mediaRecorder.start();
    setRecording(true);
    let recSecs = 0;
    const recTimer = setInterval(() => {
      recSecs++;
      const left = 30 - recSecs;
      recordStatus.textContent = left > 0 ? `${t('js.rec.counting')} (${left}s)` : t('js.rec.done');
      if (recSecs >= 30) { clearInterval(recTimer); if (mediaRecorder.state === 'recording') mediaRecorder.stop(); }
    }, 1000);
    mediaRecorder.addEventListener('stop', () => clearInterval(recTimer), { once: true });
    asrFile = null; clearAsrFile();
  } catch(err) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      recordStatus.textContent = 'Recording requires HTTPS — please upload a file instead.';
    } else if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      recordStatus.textContent = 'Microphone permission denied. Please allow access in your browser.';
    } else {
      recordStatus.textContent = t('js.rec.nomic') + err.message;
    }
  }
});

// ── Listen: transcribe ────────────────────────────────────────────────
document.getElementById('transcribeBtn').addEventListener('click', async () => {
  const rc = document.getElementById('transcribeResult'), rb = document.getElementById('transcribeBody');
  if (!asrFile) {
    rc.className='result-card visible error';
    rb.innerHTML=`<div class="error-msg">⚠ Please select or record an audio file first.</div>`;
    revealResult(rc);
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
      rc.className='result-card visible error'; rc.style.display='';
      rb.innerHTML=`<div class="error-msg">⚠ ${escHtml(err.message || t('js.err.transcribe'))}</div>`;
      revealResult(rc);
    }
  });
  setLoading(document.getElementById('transcribeBtn'), false);
});
