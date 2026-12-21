// Interface strings (English; Manx only when human-verified, ADR 0002). Loaded as a classic script in order from index.html: globals are shared across files.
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
    'card.voice':         'Orry · Manx male voice',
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
