/**
 * Turns substituted and positioned glyphs of one run (logical order) into absolute positions in
 * visual order: pen advances, GPOS offsets, cursive chains and mark attachments.
 */
import { AttachKind } from '../../enums/fonts-attach-kind.enum';
import { GlyphClass } from '../../enums/fonts-glyph-class.enum';
import type { GlyphInfo, GlyphPosition } from '../../types/fonts-layout.types';
import type { SfntFont } from './sfnt';
import type { ShapedGlyph, ShapedRun } from '../../types/fonts-shaper.types';

/** A mark nothing positioned: centred over the preceding base glyph by their outlines. */
function fallbackMarkX(
  font: SfntFont,
  buffer: readonly GlyphInfo[],
  xs: Float64Array,
  i: number
): void {
  let base = i - 1;
  while (base >= 0 && buffer[base].glyphClass === GlyphClass.Mark) base--;
  if (base < 0) return;
  const markBox = font.glyphBox(buffer[i].gid);
  const baseBox = font.glyphBox(buffer[base].gid);
  if (!markBox || !baseBox) {
    xs[i] = xs[base];
    return;
  }
  xs[i] = xs[base] + (baseBox.xMin + baseBox.xMax) / 2 - (markBox.xMin + markBox.xMax) / 2;
}

export function layoutRun(
  font: SfntFont,
  buffer: readonly GlyphInfo[],
  positions: readonly GlyphPosition[],
  cps: readonly number[],
  rtl: boolean
): ShapedRun {
  const n = buffer.length;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  let pen = 0;
  for (let k = 0; k < n; k++) {
    const i = rtl ? n - 1 - k : k;
    xs[i] = pen + positions[i].xOffset;
    ys[i] = positions[i].yOffset;
    pen += positions[i].xAdvance;
  }
  const state = new Uint8Array(n);
  const resolve = (i: number, depth: number): void => {
    if (state[i] === 2) return;
    if (state[i] === 1 || depth > n) {
      state[i] = 2;
      return;
    }
    state[i] = 1;
    const p = positions[i];
    const parent = p.attachTo;
    if (parent >= 0 && parent < n && parent !== i) {
      resolve(parent, depth + 1);
      if (p.attachKind === AttachKind.Mark) {
        xs[i] = xs[parent] + p.attachDx + p.xOffset;
        ys[i] = ys[parent] + p.attachDy + p.yOffset;
      } else if (p.attachKind === AttachKind.Cursive) {
        ys[i] = ys[parent] + p.attachDy + p.yOffset;
      }
    } else if (buffer[i].glyphClass === GlyphClass.Mark) {
      fallbackMarkX(font, buffer, xs, i);
    }
    state[i] = 2;
  };
  for (let i = 0; i < n; i++) resolve(i, 0);

  const glyphs: ShapedGlyph[] = [];
  for (let k = 0; k < n; k++) {
    const i = rtl ? n - 1 - k : k;
    const g = buffer[i];
    glyphs.push({
      gid: g.gid,
      text: String.fromCodePoint(...g.chars.map(c => cps[c])),
      x: xs[i],
      y: ys[i],
      advance: positions[i].xAdvance,
      rtl,
    });
  }
  return { glyphs, advance: pen };
}
