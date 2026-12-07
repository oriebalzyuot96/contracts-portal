import { ScriptPosition } from './enums/script-position.enum';
import type { TextStyle } from './models/text-edit-text-style.model';
import { SCRIPT_SCALE, SMALL_CAPS_SCALE } from './constants/char-look.constants';
import type { CharLook } from './types/char-look.types';
import type { CharPart } from './models/char-look-char-part.model';

/** How far a superscript rises and a subscript drops, as a share of the text's own size. */
const SUPER_RISE = 0.33;
const SUB_DROP = 0.14;

function isScripted(style: Pick<TextStyle, 'script'>): boolean {
  return style.script === ScriptPosition.Super || style.script === ScriptPosition.Sub;
}

/** Whether the look raises, lowers or capitalises letters, so it needs the run drawing. */
export function hasCharLook(style: CharLook): boolean {
  return isScripted(style) || !!style.smallCaps;
}

/** How far the text sits above (positive) or below its line's baseline, in points. */
export function scriptRise(style: Pick<TextStyle, 'script' | 'size'>): number {
  if (style.script === ScriptPosition.Super) return style.size * SUPER_RISE;
  if (style.script === ScriptPosition.Sub) return -style.size * SUB_DROP;
  return 0;
}
/**
 * The pieces a run is drawn as: at the reduced size for a super- or subscript, and for small caps
 * its lowercase letters as capitals at the small size, the rest as they are.
 */
export function drawnParts(text: string, style: TextStyle): CharPart[] {
  const sized = isScripted(style) ? { ...style, size: style.size * SCRIPT_SCALE } : style;
  if (!style.smallCaps) return [{ text, style: sized }];
  const small = { ...sized, size: sized.size * SMALL_CAPS_SCALE };
  const parts: CharPart[] = [];
  for (const ch of text) {
    const lower = ch !== ch.toUpperCase();
    const part = lower ? { text: ch.toUpperCase(), style: small } : { text: ch, style: sized };
    const last = parts[parts.length - 1];
    if (last && last.style === part.style)
      parts[parts.length - 1] = { ...last, text: last.text + part.text };
    else parts.push(part);
  }
  return parts;
}
