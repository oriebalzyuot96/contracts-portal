import { type TextFontKey } from '../types/text-edit-text-font-key.types';
import { FontMatchStatus } from '../enums/text-font-match-status.enum';

export interface FontMatch {
  readonly status: FontMatchStatus;
  /** The font the words are written in; null for Original, where the page's own font stays. */
  readonly fontName: string | null;
  /** Characters the written font has no glyph for; they would come out blank. */
  readonly missing: readonly string[];
  /** The font key that covers the missing characters, when there is one to switch to. */
  readonly suggestion: TextFontKey | null;
}
