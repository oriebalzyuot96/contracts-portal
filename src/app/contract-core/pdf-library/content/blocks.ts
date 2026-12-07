/**
 * Reading-order blocks by recursive XY-cut on the line boxes of the displayed page: whitespace
 * columns split first (right to left when the region reads right to left), then horizontal gaps
 * wider than the region's usual line gap. Bands that share a column gutter are cut together, so a
 * heading over two columns does not interleave them. Leaves split again where the font size jumps.
 */
import type { Gap, LineBox } from '../types/content-blocks.types';
import type { Matrix } from '../graphics';
import { Axis } from '../enums/content-axis.enum';
import { TextDirection } from '../enums/content-text-direction.enum';
import { apply, quadBounds } from './geometry';
import { dot, frame, unionQuad } from './layout';
import { GlyphStore } from './glyph-store';
import type { TextBlock, TextGlyph, TextLine, TextWord } from '../types/content-text.types';

const BOLD = /bold|black|heavy|semibold|demi/i;

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

/** Gaps of at least `min` in the projection of the boxes on one axis. */
function gaps(items: readonly LineBox[], axis: Axis, min: number): { gaps: Gap[]; all: number[] } {
  const spans = items
    .map(i =>
      axis === Axis.X ? [i.box.x, i.box.x + i.box.width] : [i.box.y, i.box.y + i.box.height]
    )
    .sort((a, b) => a[0] - b[0]);
  const found: Gap[] = [];
  const all: number[] = [];
  let reach = spans.length ? spans[0][1] : 0;
  for (let k = 1; k < spans.length; k++) {
    const gap = spans[k][0] - reach;
    if (gap > 0) all.push(gap);
    if (gap >= min) found.push({ start: reach, end: spans[k][0] });
    reach = Math.max(reach, spans[k][1]);
  }
  return { gaps: found, all };
}

function splitAt(items: readonly LineBox[], cuts: readonly Gap[], axis: Axis): LineBox[][] {
  const parts: LineBox[][] = cuts.map(() => []);
  parts.push([]);
  for (const item of items) {
    const start = axis === Axis.X ? item.box.x : item.box.y;
    let k = 0;
    while (k < cuts.length && start >= cuts[k].end - 1e-6) k++;
    parts[k].push(item);
  }
  return parts.filter(p => p.length);
}

const overlaps = (a: readonly Gap[], b: readonly Gap[], min: number) =>
  a.some(g => b.some(h => Math.min(g.end, h.end) - Math.max(g.start, h.start) >= min));

function xyCut(items: LineBox[], depth: number): LineBox[][] {
  if (items.length <= 1 || depth > 48) return [items];
  const size = median(items.map(i => i.size)) || 10;
  const columnGap = Math.max(1.2 * size, 8);
  const rtl = items.reduce((n, i) => n + i.rtl, 0) > items.reduce((n, i) => n + i.chars - i.rtl, 0);
  const columns = gaps(items, Axis.X, columnGap).gaps;
  if (columns.length) {
    const parts = splitAt(items, columns, Axis.X);
    if (rtl) parts.reverse();
    return parts.flatMap(p => xyCut(p, depth + 1));
  }
  const rows = gaps(items, Axis.Y, 0);
  const rowGap = Math.max(0.45 * size, 1.6 * median(rows.all));
  const bands = splitAt(
    items,
    rows.gaps.filter(g => g.end - g.start >= rowGap),
    Axis.Y
  );
  if (bands.length <= 1) return splitBySize(items);
  const merged: LineBox[][] = [];
  let previousGaps: Gap[] = [];
  for (const band of bands) {
    const bandGaps = band.length > 1 ? gaps(band, Axis.X, columnGap).gaps : [];
    if (
      merged.length &&
      bandGaps.length &&
      previousGaps.length &&
      overlaps(previousGaps, bandGaps, columnGap / 2)
    ) {
      merged[merged.length - 1].push(...band);
    } else {
      merged.push(band.slice());
    }
    previousGaps = bandGaps;
  }
  if (merged.length <= 1) return splitBySize(items);
  return merged.flatMap(p => xyCut(p, depth + 1));
}

function splitBySize(items: LineBox[]): LineBox[][] {
  const sorted = items.slice().sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const out: LineBox[][] = [];
  for (const item of sorted) {
    const last = out[out.length - 1];
    const previous = last?.[last.length - 1];
    if (previous && Math.abs(previous.size - item.size) <= 0.2 * Math.max(previous.size, item.size))
      last.push(item);
    else out.push([item]);
  }
  return out;
}

function toBlock(items: readonly LineBox[], glyphs: GlyphStore): TextBlock {
  const lines = items.map(i => i.line);
  const sizes: number[] = [];
  let bold = 0;
  const fontNames = new Set<string>();
  for (const line of lines) {
    for (const index of line.charGlyphs) {
      if (index < 0) continue;
      const fontName = glyphs.fonts[index];
      sizes.push(glyphs.size(index));
      if (BOLD.test(fontName)) bold++;
      if (fontName) fontNames.add(fontName);
    }
  }
  const rtl = items.reduce((n, i) => n + i.rtl, 0);
  const chars = items.reduce((n, i) => n + i.chars, 0);
  const boldRatio = sizes.length ? bold / sizes.length : 0;
  return {
    text: lines.map(l => l.text).join('\n'),
    dir: lines.every(l => l.dir === TextDirection.Ttb)
      ? TextDirection.Ttb
      : rtl * 2 > chars
        ? TextDirection.Rtl
        : TextDirection.Ltr,
    angle: lines[0].angle,
    bbox: quadBounds(lines.flatMap(l => [...l.quad])),
    lines,
    fontSize: {
      min: sizes.reduce((m, v) => Math.min(m, v), sizes[0] ?? 0),
      max: sizes.reduce((m, v) => Math.max(m, v), 0),
      median: median(sizes),
    },
    fontWeight: { boldRatio, bold: boldRatio > 0.5 },
    fontNames: [...fontNames],
  };
}

/**
 * A line cut at gaps wider than a column gutter (two columns on one baseline are one line in
 * the page lines but two pieces here); each piece keeps its words in logical order.
 */
function segments(line: TextLine, glyphs: GlyphStore): TextLine[] {
  if (line.words.length < 2) return [line];
  const { dir } = frame(line.angle);
  const size = median(line.words.flatMap(w => w.glyphs.map(i => glyphs.size(i)))) || 10;
  const visual = line.words
    .map((word, index) => ({
      word,
      index,
      start: dot(word.quad[0], dir),
      end: dot(word.quad[1], dir),
    }))
    .sort((a, b) => a.start - b.start);
  const groups: (typeof visual)[] = [[visual[0]]];
  for (let k = 1; k < visual.length; k++) {
    const group = groups[groups.length - 1];
    const reach = Math.max(...group.map(v => v.end));
    if (visual[k].start - reach > Math.max(1.2 * size, 8)) groups.push([visual[k]]);
    else group.push(visual[k]);
  }
  if (groups.length === 1) return [line];
  return groups.map(group => {
    const words: TextWord[] = group.sort((a, b) => a.index - b.index).map(v => v.word);
    const text = words.map(w => w.text).join(' ');
    const charGlyphs: number[] = [];
    words.forEach((w, i) => {
      if (i) charGlyphs.push(-1);
      for (let k = 0; k < w.text.length; k++)
        charGlyphs.push(w.glyphs[Math.min(k, w.glyphs.length - 1)] ?? -1);
    });
    const quad = unionQuad(
      words.map(w => w.quad),
      line.angle
    );
    return { ...line, text, words, charGlyphs, quad, bbox: quadBounds(quad) };
  });
}

/** Paragraph blocks of a page's lines, in reading order. `view` maps user space to the displayed page. */
export function layoutBlocks(
  lines: readonly TextLine[],
  input: GlyphStore | readonly TextGlyph[],
  view: Matrix
): TextBlock[] {
  const glyphs = input instanceof GlyphStore ? input : GlyphStore.from(input);
  const horizontal: LineBox[] = [];
  const other: LineBox[] = [];
  for (const line of lines.flatMap(l => segments(l, glyphs))) {
    const corners = line.quad.map(p => apply(view, p.x, p.y));
    const angle =
      (Math.atan2(corners[1].y - corners[0].y, corners[1].x - corners[0].x) * 180) / Math.PI;
    const sizes = line.charGlyphs.filter(i => i >= 0).map(i => glyphs.size(i));
    const rtl = [...line.text].filter(c => /[֐-ࣿיִ-﷿ﹰ-﻿]/.test(c)).length;
    const item = {
      line,
      box: quadBounds(corners),
      size: median(sizes) || 10,
      rtl,
      chars: [...line.text.replace(/\s/g, '')].length,
    };
    (Math.abs(angle) <= 2 ? horizontal : other).push(item);
  }
  const groups = horizontal.length ? xyCut(horizontal, 0) : [];
  const blocks = groups.filter(g => g.length).map(g => toBlock(g, glyphs));
  for (const item of other.sort((a, b) => a.box.y - b.box.y)) blocks.push(toBlock([item], glyphs));
  return blocks;
}
