/**
 * List item labels at the start of a line (in logical order): bullets, and numbering in Western
 * and Arabic-Indic digits, Latin letters, Arabic letters (أ ب ت) and roman numerals, written
 * "1." "1)" "(1)" "1-" "1.2" and, as some files mirror the bracket in right-to-left text, "1(".
 */
import { ListLabelKind } from '../../enums/accessibility-list-label-kind.enum';
import type { ListLabel } from '../../models/accessibility-list-label.model';

const NUMBER = '(?:\\d{1,3}|[٠-٩]{1,3}|[۰-۹]{1,3})';
const ROMAN = '(?:(?=[ivxIVX])(?:x{0,3}|X{0,3})(?:ix|iv|v?i{0,3}|IX|IV|V?I{0,3}))';
const LATIN_LETTER = '[a-zA-Z]';
const ARABIC_LETTER = '[أابتثجحخدذرزسشصضطظعغفقكلمنهوي]';
const LABEL = `(${NUMBER}|${ROMAN}|${LATIN_LETTER}|${ARABIC_LETTER})`;

const BULLET = /^[•●○◦▪■□‣⁃∙·➢➤►✓✔\-–—*]\s+/;
const DOTTED = new RegExp(`^${NUMBER}(?:\\.${NUMBER})+\\.?\\s+(?![a-z])`);
const NUMBERED = [
  new RegExp(`^[(\\[]${LABEL}[)\\]]\\s*`),
  new RegExp(`^\\)${LABEL}\\(\\s*`),
  new RegExp(`^${LABEL}[.)(\\-–:]\\s+`),
];
function kindOf(label: string): ListLabelKind {
  if (new RegExp(`^${NUMBER}$`).test(label)) return ListLabelKind.Number;
  if (new RegExp(`^${ROMAN}$`).test(label) && (label.length > 1 || /^[iI]$/.test(label)))
    return ListLabelKind.Roman;
  if (new RegExp(`^${ARABIC_LETTER}$`).test(label)) return ListLabelKind.ArabicLetter;
  return ListLabelKind.LatinLetter;
}

const hasBody = (body: string, label: string) =>
  !!label.trim() && !!body.slice(label.length).trim();

/** The list label a line starts with, or null; the rest of the line must not be empty. */
export function listLabel(text: string): ListLabel | null {
  const lead = text.length - text.trimStart().length;
  const body = text.slice(lead);
  const bullet = BULLET.exec(body);
  if (bullet && hasBody(body, bullet[0]))
    return { length: lead + bullet[0].length, kind: ListLabelKind.Bullet };
  const dotted = DOTTED.exec(body);
  if (dotted && hasBody(body, dotted[0]))
    return { length: lead + dotted[0].length, kind: ListLabelKind.Number };
  for (const pattern of NUMBERED) {
    const match = pattern.exec(body);
    if (match && hasBody(body, match[0]))
      return { length: lead + match[0].length, kind: kindOf(match[1]) };
  }
  return null;
}
