/**
 * Content operators for a placed glyph run: one `TJ` of hex CIDs with numeric adjustments that move
 * each glyph from where the W widths would put it to where shaping placed it, split with `Ts` where
 * glyphs are raised or lowered (marks, cursive joins). The text position ends at the run's width.
 */
import { formatNumber } from '../../objects';
import type { GlyphRun } from '../../types/fonts-truetype-font.types';

/** `width(cid)` is the W-array width in thousandths of an em. */
export function glyphRunOperators(
  run: GlyphRun,
  size: number,
  width: (cid: number) => number
): string {
  const ops: string[] = [];
  let items: string[] = [];
  let hex = '';
  let rise = 0;
  let pen = 0;
  const flushHex = () => {
    if (hex) items.push(`<${hex}>`);
    hex = '';
  };
  const flushArray = () => {
    flushHex();
    if (items.length) ops.push(`[${items.join(' ')}] TJ`);
    items = [];
  };
  for (const g of run.glyphs) {
    const y = Math.round(g.y * 1000) / 1000;
    if (y !== rise) {
      flushArray();
      ops.push(`${formatNumber(y)} Ts`);
      rise = y;
    }
    const adjust = Math.round(((pen - g.x) * 1000) / size);
    if (adjust !== 0) {
      flushHex();
      items.push(String(adjust));
      pen -= (adjust * size) / 1000;
    }
    hex += g.cid.toString(16).toUpperCase().padStart(4, '0');
    pen += (width(g.cid) * size) / 1000;
  }
  const trailing = Math.round(((pen - run.width) * 1000) / size);
  if (trailing !== 0) {
    flushHex();
    items.push(String(trailing));
  }
  flushArray();
  if (rise !== 0) ops.push('0 Ts');
  return ops.join(' ');
}

/** Two-byte big-endian CIDs, for a `Tj`. */
export function cidBytes(run: GlyphRun): Uint8Array {
  const out = new Uint8Array(run.glyphs.length * 2);
  run.glyphs.forEach((g, i) => {
    out[i * 2] = g.cid >> 8;
    out[i * 2 + 1] = g.cid & 0xff;
  });
  return out;
}
