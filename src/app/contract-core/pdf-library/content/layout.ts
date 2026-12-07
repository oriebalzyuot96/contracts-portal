/** Glyphs grouped into lines and words, lines in top-to-bottom order of the displayed page. */
import type { Matrix } from '../graphics';
import { logicalUnitText, visualToLogical } from './bidi-order';
import { TextDirection } from '../enums/content-text-direction.enum';
import { apply, quadBounds, type Point, type Quad } from './geometry';
import { GlyphStore } from './glyph-store';
import { ORIGIN, STRIDE } from '../constants/content-2.constants';
import type { Frame, LineBuild } from '../types/content-layout.types';
import type { ExtractOptions, TextGlyph, TextLine, TextWord } from '../types/content-text.types';

const frames = new Map<number, Frame>();
const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;

export function frame(angle: number): Frame {
  let cached = frames.get(angle);
  if (!cached) {
    const r = (angle * Math.PI) / 180;
    cached = {
      dir: { x: Math.cos(r), y: Math.sin(r) },
      normal: { x: -Math.sin(r), y: Math.cos(r) },
    };
    if (frames.size < 4096) frames.set(angle, cached);
  }
  return cached;
}

export const dot = (p: Point, d: Point) => p.x * d.x + p.y * d.y;

function boxToQuad(f: Frame, minU: number, maxU: number, minV: number, maxV: number): Quad {
  const { dir, normal } = f;
  const at = (u: number, v: number): Point => ({
    x: u * dir.x + v * normal.x,
    y: u * dir.y + v * normal.y,
  });
  return [at(minU, minV), at(maxU, minV), at(maxU, maxV), at(minU, maxV)];
}

/** The box of some glyph quads in a line's frame, back on the page. */
export function unionQuad(quads: readonly Quad[], angle: number): Quad {
  const f = frame(angle);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const quad of quads) {
    for (const p of quad) {
      const u = p.x * f.dir.x + p.y * f.dir.y;
      const v = p.x * f.normal.x + p.y * f.normal.y;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }
  return boxToQuad(f, minU, maxU, minV, maxV);
}

/** The box of stored glyphs `indices[from..to)` in the frame of `angle`. */
export function storeUnion(
  store: GlyphStore,
  indices: ArrayLike<number>,
  from: number,
  to: number,
  angle: number
): Quad {
  const f = frame(angle);
  const { x: dx, y: dy } = f.dir;
  const { x: nx, y: ny } = f.normal;
  const data = store.data;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let k = from; k < to; k++) {
    const at = indices[k] * STRIDE;
    for (let c = 0; c < 8; c += 2) {
      const x = data[at + c];
      const y = data[at + c + 1];
      const u = x * dx + y * dy;
      const v = x * nx + y * ny;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
  }
  return boxToQuad(f, minU, maxU, minV, maxV);
}

/** Groups glyphs into lines and words. */
export function layoutLines(
  input: GlyphStore | readonly TextGlyph[],
  view: Matrix,
  options: ExtractOptions = {}
): TextLine[] {
  const store = input instanceof GlyphStore ? input : GlyphStore.from(input);
  const data = store.data;
  const spaceThreshold = options.spaceThreshold ?? 0.15;
  const lines: LineBuild[] = [];
  const byKey = new Map<number, LineBuild[]>();
  let lastAngle = NaN;
  let normal: Point = { x: 0, y: 1 };
  let bucket: LineBuild[] = [];
  for (let index = 0; index < store.count; index++) {
    const at = index * STRIDE;
    const angle = Math.round(store.angle(index));
    const size = store.size(index);
    if (angle !== lastAngle) {
      lastAngle = angle;
      normal = frame(angle).normal;
      let found = byKey.get(angle);
      if (!found) byKey.set(angle, (found = []));
      bucket = found;
    }
    const v = data[at + ORIGIN] * normal.x + data[at + ORIGIN + 1] * normal.y;
    let line: LineBuild | undefined;
    for (let k = bucket.length - 1; k >= 0 && k >= bucket.length - 8; k--) {
      const candidate = bucket[k];
      if (Math.abs(candidate.v - v) <= 0.4 * Math.min(candidate.size, size)) {
        line = candidate;
        break;
      }
    }
    if (!line) {
      line = { angle, v, size, glyphs: [] };
      bucket.push(line);
      lines.push(line);
    }
    line.glyphs.push(index);
  }

  const built: TextLine[] = [];
  const keys: Point[] = [];
  const unitText: string[] = [];
  const unitGlyph: number[] = [];
  for (const line of lines) {
    const { dir } = frame(line.angle);
    const members = line.glyphs;
    const count = members.length;
    const starts = new Float64Array(count);
    const ends = new Float64Array(count);
    let ordered = true;
    for (let k = 0; k < count; k++) {
      const at = members[k] * STRIDE;
      starts[k] = data[at] * dir.x + data[at + 1] * dir.y;
      ends[k] = data[at + 2] * dir.x + data[at + 3] * dir.y;
      if (k && starts[k] < starts[k - 1]) ordered = false;
    }
    const order = new Array<number>(count);
    for (let k = 0; k < count; k++) order[k] = k;
    if (!ordered) order.sort((a, b) => starts[a] - starts[b]);
    const sorted = new Int32Array(count);
    for (let k = 0; k < count; k++) sorted[k] = members[order[k]];

    unitText.length = 0;
    unitGlyph.length = 0;
    let prevEnd = NaN;
    let prevSpace = false;
    for (let k = 0; k < count; k++) {
      const o = order[k];
      const index = members[o];
      const space = store.isSpace(index);
      if (
        !Number.isNaN(prevEnd) &&
        !space &&
        !prevSpace &&
        starts[o] - prevEnd > spaceThreshold * store.size(index)
      ) {
        unitText.push(' ');
        unitGlyph.push(-1);
      }
      if (space) {
        if (!prevSpace && unitText.length) {
          unitText.push(' ');
          unitGlyph.push(index);
        }
        prevSpace = true;
      } else {
        unitText.push(store.texts[index]);
        unitGlyph.push(index);
        prevSpace = false;
      }
      prevEnd = Number.isNaN(prevEnd) ? ends[o] : Math.max(prevEnd, ends[o]);
    }
    while (unitText.length && unitText[unitText.length - 1] === ' ') {
      unitText.pop();
      unitGlyph.pop();
    }
    if (!unitText.length) continue;
    let visual = '';
    for (const unit of unitText) visual += unit;
    let logical: number[] | null = null;
    let inRtl: boolean[] | null = null;
    let textDir = TextDirection.Ltr;
    if (RTL.test(visual)) {
      const result = visualToLogical(unitText, u => u);
      logical = result.order;
      inRtl = result.rtl;
      textDir = result.dir;
    }
    let text = '';
    const charGlyphs: number[] = [];
    const marks: number[] = [];
    const wordGlyphs: number[] = [];
    let open = -1;
    let openGlyphs = 0;
    const close = () => {
      if (open >= 0 && wordGlyphs.length > openGlyphs && text.slice(open).trim())
        marks.push(open, text.length, openGlyphs, wordGlyphs.length);
      else wordGlyphs.length = openGlyphs;
      open = -1;
    };
    for (let n = 0; n < unitText.length; n++) {
      const i = logical ? logical[n] : n;
      const glyph = unitGlyph[i];
      const unit =
        inRtl && glyph >= 0
          ? logicalUnitText(unitText[i], store.isVisualOrder(glyph), inRtl[i])
          : unitText[i];
      if (unit === ' ') {
        close();
        text += unit;
        charGlyphs.push(glyph);
        continue;
      }
      if (open < 0) {
        open = text.length;
        openGlyphs = wordGlyphs.length;
      }
      text += unit;
      for (let k = 0; k < unit.length; k++) charGlyphs.push(glyph);
      if (
        glyph >= 0 &&
        (wordGlyphs.length === openGlyphs || wordGlyphs[wordGlyphs.length - 1] !== glyph)
      )
        wordGlyphs.push(glyph);
    }
    close();
    const quad = storeUnion(store, sorted, 0, count, line.angle);
    const angle = line.angle;
    let words: TextWord[] | null = null;
    const finalText = text;
    built.push({
      text,
      dir: textDir,
      angle,
      quad,
      bbox: quadBounds(quad),
      get words(): TextWord[] {
        if (!words) {
          words = [];
          for (let m = 0; m < marks.length; m += 4) {
            const wq = storeUnion(store, wordGlyphs, marks[m + 2], marks[m + 3], angle);
            words.push({
              text: finalText.slice(marks[m], marks[m + 1]),
              quad: wq,
              bbox: quadBounds(wq),
              glyphs: wordGlyphs.slice(marks[m + 2], marks[m + 3]),
            });
          }
        }
        return words;
      },
      charGlyphs,
    });
    keys.push(apply(view, quad[3].x, quad[3].y));
  }
  const order = built
    .map((_, i) => i)
    .sort((a, b) => {
      const dy = keys[a].y - keys[b].y;
      return Math.abs(dy) > 2 ? dy : keys[a].x - keys[b].x;
    });
  return order.map(i => built[i]);
}
