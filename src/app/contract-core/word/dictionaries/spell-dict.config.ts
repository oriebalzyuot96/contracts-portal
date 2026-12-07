/** Asset root for English and Arabic spell data bundled with the Word editor. */
export const SPELL_DICT_ASSET_BASE = '/assets/word-contract-editor/dict/';

export const SPELL_DICT_CONTRACT_SPELL = {
  en: { aff: 'contract/en.aff', dic: 'contract/en.dic' },
  ar: { aff: 'contract/ar.aff', dic: 'contract/ar.dic' },
} as const;

/** Project glossaries plus optional open-source word lists refreshed via `npm run dict:update`. */
export const SPELL_DICT_GLOSSARY = {
  en: ['contract/en.txt', 'glossary/en-opensource.txt'],
  ar: ['contract/ar.txt', 'glossary/ar-opensource.txt'],
} as const;

/** Primary contract lists (first entry in each glossary bundle). */
export const SPELL_DICT_CONTRACT = { en: SPELL_DICT_GLOSSARY.en[0], ar: SPELL_DICT_GLOSSARY.ar[0] } as const;

export function spellDictUrl(base: string, relative: string): string {
  const root = base.endsWith('/') ? base : `${base}/`;
  return `${root}${relative}`;
}