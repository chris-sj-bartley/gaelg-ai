// How an English span is written before espeak-ng phonemises it: the browser twin of manx_tts
// ondevice/english_data.py english_phonemes() (0cdcc0d), which the bilingual voice's English inference follows.
// Acronyms, dotted initialisms and initials are spelt letter by letter ("A" as "eh", which espeak reads as the letter);
// a plural or possessive s becomes 's, so "MHKs" is said "em aitch kays". Years, pounds, abbreviations and units are
// written out. `units` is the release Normaliser's data/units.tsv.
const ABBREVIATIONS = [
  [/\bmr\./gi, 'mister'], [/\bmrs\./gi, 'misses'], [/\bms\./gi, 'miss'],
  [/\bdr\./gi, 'doctor'], [/\bst\./gi, 'saint'], [/\bco\./gi, 'company'],
  [/\bjr\./gi, 'junior'], [/\bmaj\./gi, 'major'], [/\bgen\./gi, 'general'],
  [/\bdrs\./gi, 'doctors'], [/\brev\./gi, 'reverend'], [/\blt\./gi, 'lieutenant'],
  [/\bhon\./gi, 'honourable'], [/\bsgt\./gi, 'sergeant'], [/\bcapt\./gi, 'captain'],
  [/\besq\./gi, 'esquire'], [/\bltd\./gi, 'limited'], [/\bcol\./gi, 'colonel'],
  [/\bft\./gi, 'feet'], [/\binc\./gi, 'incorporated'], [/\betc\./gi, 'et cetera'],
  [/\bvs\./gi, 'versus'], [/\bno\./gi, 'number'], [/\bfig\./gi, 'figure'],
];
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''); }
function expandYear(match, yearText, suffix = '') {
  const year = Number(yearText), hi = Math.floor(year / 100), lo = year % 100;
  let words;
  if (year >= 2000 && year <= 2009) words = `two thousand${lo ? ` and ${ONES[lo]}` : ''}`;
  else if (lo === 0) words = `${two(hi)} hundred`;
  else words = `${two(hi)}${lo < 10 ? ` oh ${ONES[lo]}` : ` ${two(lo)}`}`;
  if (suffix) words += year % 10 === 0 ? 's' : "'s";
  return words;
}
export function expandEnglish(text, units) {
  let value = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  value = value.replace(/\b((?:[A-Z][a-z]{0,3}\.){2,}|[A-Z]{2,6}|[A-Z]\.(?=\s+[A-Z]))((?:'|’)?s)?(?![A-Za-z])/g, (all, acronym, suffix) => {
    const pieces = acronym.includes('.') ? acronym.split('.').filter(Boolean) : [...acronym];
    return pieces.map((piece) => piece === 'A' ? 'eh' : piece).join(' ') + (suffix ? "'s" : '');
  });
  value = value.replace(/(?<![\d,.£$])(1[0-9]{3}|20[0-9]{2})(s|['’]s)?(?![\d,]|\.\d)/g, expandYear);
  value = value.replace(/£\s?([0-9]{1,3}(?:,[0-9]{3})*|[0-9]+)(?:\.([0-9]{2}))?(?![\d])/g,
    (_, pounds, pence) => `${pounds.replaceAll(',', '')} pound${pounds === '1' ? '' : 's'}${pence && Number(pence) ? ` ${pence}` : ''}`);
  for (const [abbr, spoken] of ABBREVIATIONS) value = value.replace(abbr, spoken);
  for (const line of units.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    const [symbol, singular, plural] = line.split('\t');
    if (!symbol || !singular || !plural) continue;
    const escaped = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    value = value.replace(new RegExp(`(?<![\\w.])([0-9]+(?:\\.[0-9]+)?) ?${escaped}(?![A-Za-z0-9]|\\.[A-Za-z])`, 'g'),
      (_, n) => `${n} ${Number(n) === 1 ? singular : plural}`);
  }
  return value.toLowerCase().replace(/[()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
}
