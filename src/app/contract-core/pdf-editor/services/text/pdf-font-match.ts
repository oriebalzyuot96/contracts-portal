import { StandardFontName } from '@contract-core/pdf-library';
import { TextFontFile } from '../../enums/text-replace-text-font-file.enum';
import {
  fontFileFor,
  isTextBox,
  showsAsText,
  standardFontFor,
} from '../../features/text-replace/text-replace.plan';
import { TEXT_FONTS } from '../../constants/text-edit.constants';
import { type TextBox } from '../../models/text-edit-text-box.model';
import { type TextFontKey } from '../../types/text-edit-text-font-key.types';
import { type TextStyle } from '../../models/text-edit-text-style.model';
import { FontMatchStatus } from '../../enums/text-font-match-status.enum';
import type { FontCoverage } from '../../types/text-font-coverage.types';
import type { FontMatch } from '../../models/text-font-match.model';

const EMBEDDED_NAMES: Readonly<Record<TextFontFile, string>> = {
  [TextFontFile.Sans]: 'IBM Plex Sans Arabic',
  [TextFontFile.SansBold]: 'IBM Plex Sans Arabic',
  [TextFontFile.Serif]: 'Amiri',
  [TextFontFile.SerifBold]: 'Amiri',
};

const STANDARD_NAMES: Readonly<Partial<Record<StandardFontName, string>>> = {
  [StandardFontName.Helvetica]: 'Helvetica',
  [StandardFontName.HelveticaBold]: 'Helvetica',
  [StandardFontName.TimesRoman]: 'Times',
  [StandardFontName.TimesRomanBold]: 'Times',
};

/** The key a box is switched to so the other embedded family writes it, for each family. */
const OTHER_FAMILY: Readonly<Record<TextFontFile, TextFontKey>> = {
  [TextFontFile.Sans]: 'times',
  [TextFontFile.SansBold]: 'times',
  [TextFontFile.Serif]: 'app',
  [TextFontFile.SerifBold]: 'app',
};

const WHITESPACE = /[\n\r\t]/g;

function sameFont(a: TextStyle, b: TextStyle): boolean {
  return a.font === b.font && a.bold === b.bold && a.italic === b.italic && a.size === b.size;
}

function requestedName(style: TextStyle): string {
  return TEXT_FONTS.find(font => font.key === style.font)?.label ?? style.font;
}

/** The embedded family that covers every letter of the text with its look, or null when none does. */
function coveringKey(
  style: TextStyle,
  text: string,
  coverage: FontCoverage
): TextFontKey | null {
  const file = fontFileFor(style);
  const other = fontFileFor({ ...style, font: OTHER_FAMILY[file] });
  const missing = coverage(other, text);
  return missing && !missing.length ? OTHER_FAMILY[file] : null;
}

/**
 * How the words of an edited box get their font when written: kept as the page has them,
 * matched by a standard or app font, or replaced by an embedded one. Null for boxes that hold
 * no words. `opened` is the look the box had when it was opened on a line of the page.
 */
export function fontMatchFor(
  box: TextBox,
  opened: TextStyle | null,
  coverage: FontCoverage
): FontMatch | null {
  if (!isTextBox(box)) return null;
  const { style, text } = box;
  const kept =
    opened !== null &&
    box.original !== null &&
    text === box.original &&
    !box.runs?.length &&
    sameFont(style, opened);
  if (kept) return { status: FontMatchStatus.Original, fontName: null, missing: [], suggestion: null };
  if (!showsAsText(box))
    return {
      status: FontMatchStatus.Matched,
      fontName: requestedName(style),
      missing: [],
      suggestion: null,
    };
  const standard = standardFontFor(style, text);
  if (standard)
    return {
      status: FontMatchStatus.Matched,
      fontName: STANDARD_NAMES[standard] ?? standard,
      missing: [],
      suggestion: null,
    };
  const file = fontFileFor(style);
  const probe = text.replace(WHITESPACE, '');
  const missing = coverage(file, probe) ?? [];
  const matched = style.font === 'app' && !missing.length;
  return {
    status: matched ? FontMatchStatus.Matched : FontMatchStatus.Replaced,
    fontName: EMBEDDED_NAMES[file],
    missing,
    suggestion: missing.length ? coveringKey(style, probe, coverage) : null,
  };
}

/**
 * Whether Apply can only hide the original text of the box, not remove it: the box sits over a
 * line of the page, and the real text replace is off or has no line to take out. The old words
 * then stay in search and copy.
 */
export function coversOriginalText(box: TextBox, realTextReplace: boolean): boolean {
  if (!box.cover || !isTextBox(box)) return false;
  return !realTextReplace || !box.replaces;
}
