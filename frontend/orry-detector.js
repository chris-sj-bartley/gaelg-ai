// Copied unchanged from manx-reader c7d3f2c extension/detector.js (model: extension/detector.json at 0be390a,
// now frontend/static/orry-detector.json). Change it there and copy it here, so the Reader and the site agree.
// Manx detector: decides, sentence by sentence, which text in a read is Manx. Pure, so it runs in Node too,
// and data-driven, so a later route can reuse it (ADR 0001 (b)): the model is detector.json, built from the
// Manx Corpus by scripts/build-detector.mjs, and the rules' test cases are test/cases/detector.json.
//
//   detect([{ text: "Ta mee goll thie. I am going home.", lang: undefined }], { normaliser, model })
//   // -> [{ block: 0, start: 0, end: 16, lang: "gv", break: "sentence" },
//   //     { block: 0, start: 17, end: 33, lang: "en", break: "block" }]
//
// Rules:
//  - a block's `lang` (from a `lang` attribute on its element or an ancestor below <html>) is trusted:
//    "gv" (or gv-*) is Manx, anything else is not;
//  - otherwise each sentence (Normaliser chunks up to a sentence or block break) is classified by a
//    character-trigram naive-Bayes model: Manx or not Manx ("en");
//  - a sentence under 3 words (as written) takes the language of the nearest decided sentence before it, else after it;
//    if the read has no other, the whole read's text is classified;
//  - inside a not-Manx sentence, a quoted span (‘…’ “…” "…") that classifies as Manx becomes a Manx piece, and
//    inside a Manx sentence, a quoted span of 2 or more words that classifies as not Manx becomes a not-Manx piece
//    (a quoted English title in Manx text, 2026-12-16); a bracketed span without digits counts as a quote (an English
//    gloss in brackets), 2026-12-16;
//  - inside a sentence, a clause (a Normaliser chunk ending at a clause break) of 2 or more words whose own score
//    favours the other language by at least CLAUSE_MARGIN becomes a piece of that language ("Dreggyr eh, “If you
//    weren't a gentleman…”"), 2026-12-16;
//  - inside a Manx sentence, a run of capitalised words that does not start the sentence and scores not Manx by at
//    least NAME_MARGIN becomes a not-Manx piece (English names: Candice Bergen, New Zealand), 2026-12-16.
// Margins were set on the Manx Corpus, Manx and English columns side by side (manx_tts docs/plans/bilingual_voice.md).

const MIN_WORDS = 3;
const CLAUSE_MARGIN = 20;
const NAME_MARGIN = 15;
const NAME_RUN = /(?<=[\p{Ll}\p{N},;:] |\()\p{Lu}[\p{L}'’-]*(?: (?:\p{Lu}[\p{L}'’-]*|of|the|and))*/gu;
const QUOTED = /‘([^’]+)’|“([^”]+)”|"([^"]+)"|\(([^()\d]+)\)/g; // brackets as quotes, but not citations (digits)

/** The text the model sees: lowercase letters and apostrophes, words padded with one space. */
export function features(text) {
  const t = text.normalize("NFC").toLowerCase().replace(/[’‘ʼ]/g, "'").replace(/[^\p{L}']+/gu, " ").trim();
  return t ? ` ${t} ` : "";
}

/** Log-likelihood ratio, Manx over English, summed over the text's trigrams. */
export function score(model, text) {
  const f = features(text);
  let s = 0;
  for (let i = 0; i + 3 <= f.length; i++) s += model.trigrams[f.slice(i, i + 3)] ?? 0;
  return s;
}

/** "gv", "en", or null when the text gives no evidence either way. */
export function classify(model, text) {
  const s = score(model, text);
  return s > 0 ? "gv" : s < 0 ? "en" : null;
}

const trusted = (lang) => (lang ? (/^gv(-|$)/i.test(lang) ? "gv" : "en") : null);
const words = (text) => text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0; // as written

/**
 * The read's pieces in order, [{ block, start, end, lang, break, sentence: { start, end } }]: its sentences,
 * with quotes, clauses and names of the other language split out as pieces of their own. A piece ending inside a sentence
 * has break "none"; `sentence` is the span of the sentence a piece belongs to.
 */
export function detect(blocks, { normaliser, model }) {
  const sentences = [];
  for (const [block, b] of blocks.entries()) {
    let cur = [];
    for (const c of normaliser.normalise(b.text)) {
      cur.push(c);
      if (c.break === "clause") continue;
      const start = cur[0].start;
      sentences.push({ block, start, end: c.end, break: c.break, short: words(b.text.slice(start, c.end)) < MIN_WORDS,
        lang: trusted(b.lang), trusted: !!b.lang, clauses: cur.length > 1 ? cur.map((k) => [k.start, k.end]) : [] });
      cur = [];
    }
  }
  const text = (s) => blocks[s.block].text.slice(s.start, s.end);
  for (const s of sentences) if (!s.lang && !s.short) s.lang = classify(model, text(s));
  const decided = sentences.map((s) => s.lang);
  let whole;
  for (const [i, s] of sentences.entries()) {
    if (s.lang) continue;
    const before = decided.slice(0, i).reverse().find(Boolean), after = decided.slice(i + 1).find(Boolean);
    s.lang = before ?? after ?? (whole ??= classify(model, sentences.map(text).join(" ")) ?? "gv");
  }
  return sentences.flatMap((s) => split(s, blocks[s.block].text, model));
}

const piece = ({ block, start, end, lang, break: brk }) => ({ block, start, end, lang, break: brk, sentence: { start, end } });

// The sentence's pieces: spans of the other language (quotes, then clauses, then names; an overlapping later one is
// dropped) and the sentence's language around them. The sentence's span stops at its first and last words, so a quote
// mark just outside it is looked at too.
function split(s, source, model) {
  if (s.trusted && s.lang === "gv") return [piece(s)]; // a caller's or the markup's Manx label is not second-guessed
  const other = s.lang === "gv" ? "en" : "gv";
  const leans = (t, margin) => (other === "en" ? score(model, t) <= -margin : score(model, t) >= margin);
  const spans = [];
  const from = s.start - (/[‘“"(]/.test(source[s.start - 1] ?? "") ? 1 : 0);
  const to = s.end + (/[’”")]/.test(source[s.end] ?? "") ? 1 : 0);
  for (const m of source.slice(from, to).matchAll(QUOTED)) {
    const inner = m[1] ?? m[2] ?? m[3] ?? m[4];
    if (classify(model, inner) !== other || (other === "en" && words(inner) < 2)) continue; // a one-word quote stays: often a Manx word
    spans.push([from + m.index + 1, from + m.index + 1 + inner.length]);
  }
  if (!s.trusted) for (const [a, b] of s.clauses) if (words(source.slice(a, b)) >= 2 && leans(source.slice(a, b), CLAUSE_MARGIN)) spans.push([a, b]);
  if (other === "en" && !s.trusted)
    for (const m of source.slice(s.start, s.end).matchAll(NAME_RUN))
      if (leans(m[0], NAME_MARGIN)) spans.push([s.start + m.index, s.start + m.index + m[0].length]);
  const kept = [];
  for (const sp of spans) if (!kept.some(([a, b]) => sp[0] < b && a < sp[1])) kept.push(sp);
  kept.sort((x, y) => x[0] - y[0]);
  const out = [];
  let at = s.start;
  const own = (start, end, brk) => { if (end > start) out.push({ ...piece(s), start, end, break: brk }); };
  for (const [start, end] of kept) {
    own(at, start, "none");
    out.push({ ...piece(s), start, end, lang: other, break: "none" });
    at = end;
  }
  if (out.length && at >= s.end) out.at(-1).break = s.break;
  else own(at, s.end, s.break);
  return out;
}
