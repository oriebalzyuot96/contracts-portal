import { TextFontFile } from '../enums/text-replace-text-font-file.enum';

/**
 * The characters of a text an embedded font has no glyph for, or null while the font is still
 * loading and nothing is known yet.
 */
export type FontCoverage = (file: TextFontFile, text: string) => readonly string[] | null;
