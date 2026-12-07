import { SPELL_DICT_GLOSSARY, spellDictUrl } from './spell-dict.config';

const splitWords = (text: string) => text.split(/\s+/).filter(Boolean);

/** Words from one or more whitespace-separated glossary files (order preserved, duplicates allowed for raw vocab). */
export function mergeGlossaryTexts(...texts: string[]): string[] {
  const out: string[] = [];
  for (const text of texts) {
    if (text) out.push(...splitWords(text));
  }
  return out;
}

export async function fetchGlossaryBundle(
  base: string,
  fetchText: (url: string) => Promise<string>
): Promise<string[]> {
  const en = await Promise.all(SPELL_DICT_GLOSSARY.en.map(f => fetchText(spellDictUrl(base, f))));
  const ar = await Promise.all(SPELL_DICT_GLOSSARY.ar.map(f => fetchText(spellDictUrl(base, f))));
  return mergeGlossaryTexts(...en, ...ar);
}