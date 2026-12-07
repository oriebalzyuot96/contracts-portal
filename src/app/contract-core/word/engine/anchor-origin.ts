/** Where a floating object anchored to a character or a line takes its origin, relative to the paragraph's line. */
import type { Line } from './layout';
import type { AnchorInline } from './model';

/**
 * The offset of the anchor's origin from the paragraph's left edge and from the top of its line's row.
 * Only an object positioned from its character (horizontally) or from its line (vertically) has one;
 * any other keeps the paragraph's own origin.
 */
export function anchorOrigin(inline: AnchorInline, line: Line, along: number): { x: number; y: number } {
  const fromCharacter = inline.h.from === 'character';
  return {
    x: fromCharacter ? line.x + (line.rtl ? line.natural - along : along) : 0,
    y: inline.v.from === 'line' ? line.pushDown : 0,
  };
}
