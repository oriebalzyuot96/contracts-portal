import { TextAlign } from '../enums/text-align.enum';
import { TextDir } from '../enums/text-dir.enum';
import { ScriptPosition } from '../enums/script-position.enum';
import type { TextFontKey } from '../types/text-edit-text-font-key.types';

/** How a text box is drawn. Sizes are PDF points. */
export interface TextStyle {
  readonly font: TextFontKey;
  readonly size: number;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strike: boolean;
  /** Raised or lowered smaller letters; the stored text keeps its characters. */
  readonly script?: ScriptPosition;
  /** Lowercase letters drawn as small capitals; the stored text keeps its case. */
  readonly smallCaps?: boolean;
  /** #rrggbb */
  readonly color: string;
  /** #rrggbb, or null for none. */
  readonly highlight: string | null;
  readonly align: TextAlign;
  readonly lineHeight: number;
  /** Extra space between letters, in points. */
  readonly letterSpacing: number;
  readonly dir: TextDir;
  /** Space before the text on its starting side, in points (Word's Increase Indent). */
  readonly indent: number;
  /** Space after each paragraph, in points (Word's Spacing After). */
  readonly paragraphSpacing?: number;
}
