// Feedback form. Loaded as a classic script in order from index.html: globals are shared across files.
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
    if(!message){ rc.className='result-card visible error'; rc.style.display=''; rb.innerHTML=`<div class="error-msg">⚠ ${t('js.feedback.empty')}</div>`; revealResult(rc); return; }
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
      rc.className='result-card visible error'; rc.style.display='';
      rb.innerHTML=`<div class="error-msg">⚠ ${escHtml(err.message||t('js.feedback.fail'))}</div>`;
    }
    setLoading(btn,false);
    revealResult(rc);
  });
})();
