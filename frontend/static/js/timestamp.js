// Timestamp: forced alignment as an async job with polling. Loaded as a classic script in order from index.html: globals are shared across files.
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
