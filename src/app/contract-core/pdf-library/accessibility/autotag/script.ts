import type { ScriptCounts } from '../../models/accessibility-script-counts.model';
import type { Languages } from '../../models/accessibility-languages.model';
/** Languages from scripts: Arabic letters against Latin letters, for /Lang on elements and the document. */

const LETTER = /\p{L}/u;
const ARABIC = /\p{Script=Arabic}/u;
const LATIN = /\p{Script=Latin}/u;

export function countScripts(
  text: string,
  into: ScriptCounts = { arabic: 0, latin: 0 }
): ScriptCounts {
  for (const ch of text) {
    if (!LETTER.test(ch)) continue;
    if (ARABIC.test(ch)) into.arabic++;
    else if (LATIN.test(ch)) into.latin++;
  }
  return into;
}

/** The language of the majority script, or undefined for text without letters. */
export function languageOf(counts: ScriptCounts, languages: Languages): string | undefined {
  if (!counts.arabic && !counts.latin) return undefined;
  return counts.arabic >= counts.latin ? languages.arabic : languages.latin;
}

/** True when the language tag names Arabic (ar, ar-SA). */
export const isArabicTag = (tag: string) => /^ar(-|$)/i.test(tag);
