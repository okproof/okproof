// Language hints for the relevance check and brief-check (issue #39). Zero dependencies: small stop-word lists and
// suffix stripping for German, Spanish and French. English stays the default and its behaviour is unchanged; the
// other languages only widen what counts as "the same word", so the check stays advisory for them.

export type Lang = 'en' | 'de' | 'es' | 'fr';

const list = (s: string): Set<string> => new Set(s.split(' '));

const EN = list('the and for with can is are to of in a an not be it that this when then user must');
const DE = list(
  'der die das den dem des und oder nicht ein eine einen einem einer eines ist sind wird werden kann können mit von zu zum zur im in auf für bei nach wenn dann auch aus als sich es sie er wir ihr nur noch kein keine muss müssen soll sollen darf dass ohne über unter nutzer benutzer',
);
const ES = list(
  'el la los las un una unos unas y o no es son puede pueden de del al con en por para que se su sus lo cuando entonces como más sin debe deben sobre usuario nunca siempre',
);
const FR = list(
  "le la les un une des et ou ne pas est sont peut peuvent de du au aux avec en pour que qui se son sa ses sur dans quand alors comme plus sans doit doivent utilisateur jamais toujours l d qu",
);

/** Extra stop words per language, dropped from criterion keywords. */
export const STOP_BY_LANG: Record<Lang, Set<string>> = { en: new Set(), de: DE, es: ES, fr: FR };

/** Letters from any script, plus combining marks. Used instead of a-z so "über" or "cliente" is one word. */
export const isLetter = (ch: string): boolean => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch > '\u007f' && /[\p{L}\p{M}]/u.test(ch));

/** Lower-case words of a text, Unicode letters and digits kept, apostrophes inside a word kept. */
export function unicodeWords(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (const ch of text.toLowerCase().replace(/[’]/g, "'")) {
    if (isLetter(ch) || (ch >= '0' && ch <= '9') || ch === "'") cur += ch;
    else if (cur) {
      out.push(cur);
      cur = '';
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Best guess of the text's language from function words: a language needs at least 2 hits and more than English has. */
export function detectLang(text: string): Lang {
  const ws = unicodeWords(text.slice(0, 2000));
  const score = (set: Set<string>): number => ws.filter((w) => set.has(w)).length;
  const en = score(EN);
  let best: Lang = 'en';
  let top = Math.max(en, 1);
  for (const l of ['de', 'es', 'fr'] as const) {
    const s = score(STOP_BY_LANG[l]);
    if (s >= 2 && s > top) {
      best = l;
      top = s;
    }
  }
  return best;
}

const SUFFIXES: Record<Lang, string[]> = {
  en: [],
  de: ['ungen', 'ung', 'keit', 'heit', 'ern', 'en', 'er', 'es', 'e', 'n', 's'],
  es: ['aciones', 'ación', 'mente', 'ando', 'iendo', 'ados', 'adas', 'ado', 'ada', 'ar', 'er', 'ir', 'es', 's', 'o', 'a'],
  fr: ['ations', 'ation', 'ement', 'ements', 'ées', 'ée', 'er', 'es', 's', 'e'],
};

/** Plausible stems for a non-English word: the word and itself minus one common suffix (the stem keeps at least 4 letters). */
export function foreignForms(w: string, lang: Lang): string[] {
  const out = [w];
  for (const suf of SUFFIXES[lang]) {
    if (w.length - suf.length >= 4 && w.endsWith(suf)) {
      out.push(w.slice(0, -suf.length));
      break;
    }
  }
  // German umlaut folding: "zahlungen" vs "zählungen"
  if (lang === 'de') for (const f of [...out]) out.push(f.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss'));
  return out;
}

/** Words that carry the modality of a rule (must / never / always / shall / cannot) in each language. */
export const MODALS: Record<Lang, { never: string[]; cannot: string[]; must: string[]; shall: string[]; always: string[] }> = {
  en: { never: [], cannot: [], must: [], shall: [], always: [] },
  de: { never: ['nie', 'niemals'], cannot: [], must: ['muss', 'müssen', 'mussen'], shall: ['soll', 'sollen', 'sollte'], always: ['immer', 'stets', 'jederzeit'] },
  es: { never: ['nunca', 'jamás', 'jamas'], cannot: [], must: ['debe', 'deben', 'tiene', 'tienen'], shall: ['deberá', 'deberán'], always: ['siempre'] },
  fr: { never: ['jamais'], cannot: [], must: ['doit', 'doivent'], shall: ['devra', 'devront'], always: ['toujours'] },
};

export const NEGATORS_BY_LANG = new Set(['nicht', 'kein', 'keine', 'keinen', 'keinem', 'keiner', 'nie', 'niemals', 'ohne', 'nunca', 'jamás', 'jamas', 'sin', 'ni', 'ninguno', 'ninguna', 'pas', 'jamais', 'sans', 'aucun', 'aucune', 'ne']);
