/**
 * Errors and ceilings for font files. Fonts are untrusted input (they arrive with templates and
 * uploads), so every read is bounds-checked and every loop is capped; a bad font raises one of
 * these typed errors instead of reading garbage, hanging or exhausting memory.
 */
import { PdfLimitError, PdfParseError } from '../../errors';
import { FONT_LIMITS } from '../../constants/fonts-3.constants';

/** The bytes are not a font this module can read (truncated, bad offsets, unknown format). */
export class FontParseError extends PdfParseError {
  constructor(message: string, offset?: number) {
    super(`Font: ${message}`, offset);
    this.name = 'FontParseError';
  }
}

/** A font crossed one of the {@link FONT_LIMITS}: treated as hostile. */
export class FontLimitError extends PdfLimitError {
  constructor(message: string) {
    super(`Font: ${message}`);
    this.name = 'FontLimitError';
  }
}
/** Text has characters the font has no glyph for; `characters` lists each once. */
export class MissingGlyphError extends Error {
  constructor(
    readonly fontName: string,
    readonly characters: readonly string[]
  ) {
    const list = characters
      .map(c => `"${c}" (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')})`)
      .join(', ');
    super(`Font ${fontName} has no glyph for ${list}`);
    this.name = 'MissingGlyphError';
  }
}
