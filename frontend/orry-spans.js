// Orry's spans for one text: which stretches are Manx and which English, in order, ready to encode.
// The Manx detector (orry-detector.js) decides sentence by sentence, and splits out English quotes, clauses
// and names inside Manx sentences; the Normaliser then marks the English spans inside the Manx it keeps
// (acronyms, titles, initials, units). This is manx-reader's reading plan (extension/reading-plan.js, plan())
// without the Reader's pauses, rates and Skip English. Pure, so the tests run it in Node.
import { detect } from './orry-detector.js';

/**
 * [{ parts: [{ lang: "gv" | "en", text }], break: "none" | "clause" | "sentence" | "block" }]
 * Manx parts are the Normaliser's speakable text; English parts are the source text as written, for the
 * English front end. A chunk with break "none" runs straight on into the next (a language switch mid-sentence).
 */
export function orrySpans(text, { normaliser, model }) {
  return detect([{ text }], { normaliser, model }).flatMap((piece) => {
    const chunks = normaliser.normalise(text.slice(piece.start, piece.end)).map((c) => ({
      parts: piece.lang === 'gv'
        ? c.parts
        : [{ lang: 'en', text: text.slice(piece.start + c.start, piece.start + c.end) }],
      break: c.break,
    }));
    if (chunks.length) chunks.at(-1).break = piece.break;
    return chunks;
  });
}
