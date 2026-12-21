// Copied unchanged from manx-reader 015cbce (branch names-english) extension/detector.js (model: extension/detector.json,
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
//  - a run of capitalised words that does not start the sentence (a name run; one letter alone is an initial and is
//    left to the Normaliser, as is a run in capitals, an acronym) is a name, and names are read in English (2026-12-21; was: only names scoring English
//    by 15, 2026-12-16), unless the name is Manx: one of the model's places (Learn Manx's place names: Maughold,
//    Snaefell), or holding a Manx name form (Nerin, Illiam, Doolish: names the Manx Corpus's Manx cells use and its
//    English cells don't). The English forms among Learn Manx's place names (englishPlaces: Port Erin, whose Manx is
//    Purt Chiarn; Ballaugh, Bulgham Bay) are English, first. Inside a Manx sentence, a name spelt clearly Manx (scoring Manx by MANX_SPELLING: Ellan
//    Vannin, Jee) is Manx too; an English name there becomes a not-Manx piece (Candice Bergen, Ned Maddrell, Manx
//    Radio). Inside a not-Manx sentence, a Manx name of a place or a Manx name form of 4+ letters becomes a Manx piece
//    (Slieau Managh, Illiam Dhone; spelling alone is not trusted there: short English names often score Manx).
// Margins were set on the Manx Corpus, Manx and English columns side by side (manx_tts docs/plans/bilingual_voice.md).

const MIN_WORDS = 3;
const CLAUSE_MARGIN = 20;
const MANX_SPELLING = 5;
// A title's or initial's dot does not end a run (Mr. Ned Maddrell, G. N. Burns): inside a sentence, the Normaliser has
// already decided a dot is not a sentence end.
const NAME_RUN = /(?<=[\p{Ll}\p{N},;:] |\()\p{Lu}[\p{L}'’-]*(?:\.? (?:(?:of|the|and|ny|yn|y|e|ne) )*\p{Lu}[\p{L}'’-]*)*/gu; // joiners (of, the; Manx ny, y, e) only between capitalised words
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

/** A word as manxNames keys it: lowercase, one apostrophe. */
export const nameKey = (word) => word.normalize("NFC").toLowerCase().replace(/[’‘ʼ]/g, "'");
const placeKey = (name) => nameKey(name).replace(/'/g, "").replace(/[\s-]+/g, " ").trim();
const nameSets = new WeakMap();
function names(model) {
  if (!nameSets.has(model)) nameSets.set(model, { manx: new Set(model.manxNames ?? []), places: new Set((model.places ?? []).map(placeKey)),
    englishPlaces: new Set((model.englishPlaces ?? []).map(placeKey)) });
  return nameSets.get(model);
}

/** "gv" if a name run is a Manx name, else "en"; `sentence` is the language of the sentence it is in. */
export function nameLang(model, run, sentence) {
  const { manx, places, englishPlaces } = names(model);
  if (englishPlaces.has(placeKey(run))) return "en";
  if (places.has(placeKey(run))) return "gv";
  const ws = run.replace(/\./g, "").split(" ").filter((w) => !/^(of|the|and|ny|yn|y|e|ne)$/.test(w)).map(nameKey);
  if (ws.some((w) => manx.has(w) && (sentence === "gv" || w.length > 3))) return "gv";
  return sentence === "gv" && score(model, run) >= MANX_SPELLING ? "gv" : "en";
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
  if (!s.trusted)
    for (const m of source.slice(s.start, s.end).matchAll(NAME_RUN))
      if (/\p{L}{2}/u.test(m[0]) && /\p{Ll}/u.test(m[0]) && nameLang(model, m[0], s.lang) === other) spans.push([s.start + m.index, s.start + m.index + m[0].length]);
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
