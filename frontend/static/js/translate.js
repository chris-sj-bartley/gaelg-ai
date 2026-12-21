// Translate: input counter, language swap, translate, speak output, mic input. Loaded as a classic script in order from index.html: globals are shared across files.
const translateInputEl=document.getElementById('translateInput'), translateCharCount=document.getElementById('translateCharCount');
translateInputEl.addEventListener('input',()=>{
  const n=translateInputEl.value.length;
  translateCharCount.textContent=`${n} / ${MAX_CHARS}`;
  translateCharCount.classList.toggle('warn',n>MAX_CHARS*0.9);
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

  if (!text) { out.textContent = t('js.err.empty'); return; }
  if (srcLang === tgtLang) { out.textContent = t('js.err.samelang'); return; }

  const direction = srcLang === 'gv' ? 'gv2en' : 'en2gv';
  setLoading(btn, true);
  out.textContent = '\u2026';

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
      out.textContent = '\u26a0 ' + (err.message || t('js.err.translate'));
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
(function(){
  let tMicRecorder=null, tMicChunks=[];
  const micBtn=document.getElementById('translateMicBtn');
  const MIC_SVG='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zM17.91 11c-.49 0-.9.36-.98.85C16.52 14.2 14.47 16 12 16s-4.52-1.8-4.93-4.15c-.08-.49-.49-.85-.98-.85-.61 0-1.09.54-1 1.14.49 3 2.89 5.35 5.91 5.78V20c0 .55.45 1 1 1s1-.45 1-1v-2.08c3.02-.43 5.42-2.78 5.91-5.78.1-.6-.39-1.14-1-1.14z"/></svg>';
  micBtn.addEventListener('click', async ()=>{
    if(tMicRecorder && tMicRecorder.state==='recording'){ tMicRecorder.stop(); return; }
    try {
      const stream=await navigator.mediaDevices.getUserMedia(AUDIO_CONSTRAINTS);
      tMicChunks=[];
      tMicRecorder=newRecorder(stream);
      tMicRecorder.ondataavailable=e=>{if(e.data.size>0)tMicChunks.push(e.data);};
      tMicRecorder.onstop=async()=>{
        stream.getTracks().forEach(t=>t.stop());
        micBtn.classList.remove('recording');
        micBtn.innerHTML=MIC_SVG;
        micBtn.disabled=true;
        try {
          const form=new FormData();
          form.append('file',recFile(tMicRecorder,tMicChunks));
          const srcLang=document.getElementById('srcLang').value;
          const endpoint=srcLang==='gv'?'/transcribe':'/transcribe_en';
          const res=await fetch(`${API_BASE}${endpoint}`,{method:'POST',body:form});
          const data=await res.json();
          if(!res.ok) throw new Error(data.detail||'Transcription failed.');
          document.getElementById('translateInput').value=data.transcript;
          if(data.transcript) document.getElementById('translateBtn').click();
        } catch(err){ /* silently ignore */ }
        micBtn.disabled=false;
      };
      tMicRecorder.start();
      micBtn.classList.add('recording');
      micBtn.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 6h12v12H6z"/></svg>';
      setTimeout(()=>{ if(tMicRecorder&&tMicRecorder.state==='recording') tMicRecorder.stop(); },30000);
    } catch(err){ micBtn.classList.remove('recording'); micBtn.innerHTML=MIC_SVG; }
  });
})();
