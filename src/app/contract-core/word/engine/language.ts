/** What a language choice applies to. */
export enum LanguageScope {
  Selection = 'selection',
  Paragraph = 'paragraph',
  Document = 'document',
}

/** A language the editor offers for text, with the key of its name. */
export interface LanguageChoice {
  tag: string;
  key: string;
  /** Arabic tags go to the complex script attribute (w:bidi) of w:lang, the others to w:val. */
  complex: boolean;
}

export const LANGUAGES: readonly LanguageChoice[] = [
  { tag: 'en-US', key: 'WORD_EDITOR_LANG_EN_US', complex: false },
  { tag: 'en-GB', key: 'WORD_EDITOR_LANG_EN_GB', complex: false },
  { tag: 'ar-SA', key: 'WORD_EDITOR_LANG_AR_SA', complex: true },
  { tag: 'ar-EG', key: 'WORD_EDITOR_LANG_AR_EG', complex: true },
  { tag: 'ar-AE', key: 'WORD_EDITOR_LANG_AR_AE', complex: true },
  { tag: 'ar-JO', key: 'WORD_EDITOR_LANG_AR_JO', complex: true },
];

/** The attributes of w:lang for a tag, keeping the other script's setting of `current`. */
export function langAttributes(tag: string, current: { val?: string | null; bidi?: string | null }): Record<string, string> {
  const choice = LANGUAGES.find(l => l.tag === tag);
  const out: Record<string, string> = {};
  if (current.val) out['val'] = current.val;
  if (current.bidi) out['bidi'] = current.bidi;
  out[choice?.complex ?? tag.startsWith('ar') ? 'bidi' : 'val'] = tag;
  return out;
}
