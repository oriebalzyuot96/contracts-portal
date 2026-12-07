/**
 * Content operators that show one piece of a line in its bundled face, shaped (bidi, Arabic
 * joining, ligatures, marks) by the TrueType module and fitted to the width the layout measured
 * with the document's font: the glyphs are scaled horizontally (Tz) so the piece starts and ends
 * where the editor drew it, and CSS letter and word spacing are added between clusters.
 */
import { formatNumber } from '@contract-core/pdf-library';
import {
  MissingGlyphPolicy,
  TextDirection,
  type GlyphRun,
  type PlacedGlyph,
  type TrueTypeFont,
} from '@contract-core/pdf-library/fonts/truetype';

const TATWEEL = '\u{640}';
const MIN_SCALE = 0.25;
const MAX_SCALE = 4;
/** Slant of a synthetic oblique, as browsers draw italic for a face without one (about 12 degrees). */
const OBLIQUE = 0.2;

export interface TextRunSpec {
  font: TrueTypeFont;
  /** Resource name of the font on the page, with its slash. */
  resource: string;
  text: string;
  rtl: boolean;
  /** Font size in layout pixels. */
  size: number;
  x: number;
  baseline: number;
  /** Width the layout gave the piece, spacing included. */
  width: number;
  letterSpacing: number;
  wordSpacing: number;
  italic: boolean;
  color: string;
  /** Tatweels to add: offset in `text` after which they go, and how many. */
  kashida?: readonly (readonly [number, number])[];
}

const n = formatNumber;
const isMark = (s: string) => /^\p{M}+$/u.test(s);

/** The text with kashida tatweels inserted (they join the letters on both sides). */
export function withKashida(text: string, kashida: TextRunSpec['kashida']): string {
  if (!kashida?.length) return text;
  let out = '';
  let at = 0;
  for (const [k, count] of [...kashida].sort((a, b) => a[0] - b[0])) {
    if (k < at || k > text.length) continue;
    out += text.slice(at, k) + TATWEEL.repeat(count);
    at = k;
  }
  return out + text.slice(at);
}

/** Moves each cluster by the spacing of the clusters before it; `scale` is the Tz the run is drawn with. */
function spaced(run: GlyphRun, spec: TextRunSpec, scale: number): GlyphRun {
  if (!spec.letterSpacing && !spec.wordSpacing) return run;
  let shift = 0;
  let pending = 0;
  const glyphs: PlacedGlyph[] = run.glyphs.map(g => {
    if (g.text && !isMark(g.text)) {
      shift += pending;
      pending = 0;
    }
    const chars = Array.from(g.text);
    pending +=
      spec.letterSpacing * chars.length +
      spec.wordSpacing * chars.filter(c => c === ' ' || c === '\u{a0}').length;
    return { ...g, x: g.x + shift / scale };
  });
  return { ...run, glyphs, width: run.width + (shift + pending) / scale };
}

/** Spacing the CSS adds to the piece, in layout pixels. */
export function addedSpacing(text: string, letterSpacing: number, wordSpacing: number): number {
  const chars = Array.from(text);
  return (
    letterSpacing * chars.length +
    wordSpacing * chars.filter(c => c === ' ' || c === '\u{a0}').length
  );
}

/** `rg` operator for a #RRGGBB colour. */
export function fillColor(hex: string): string {
  return `${rgbOf(hex).map(n).join(' ')} rg`;
}

export function strokeColor(hex: string): string {
  return `${rgbOf(hex).map(n).join(' ')} RG`;
}

export function rgbOf(hex: string): [number, number, number] {
  const v = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '000000';
  return [0, 2, 4].map(i => Math.round((parseInt(v.slice(i, i + 2), 16) / 255) * 1000) / 1000) as [
    number,
    number,
    number,
  ];
}

const runs = new WeakMap<TrueTypeFont, Map<string, GlyphRun>>();
const RUN_CACHE = 50_000;

/**
 * The shaped run at a size. Shaping is the costly step and contracts repeat their words, so runs
 * are kept per face at 1 pt and scaled; the first shaping records the glyphs for embedding.
 */
function shaped(font: TrueTypeFont, text: string, rtl: boolean, size: number): GlyphRun {
  let cache = runs.get(font);
  if (!cache) runs.set(font, (cache = new Map()));
  const key = (rtl ? 'r' : 'l') + text;
  let unit = cache.get(key);
  if (!unit) {
    unit = font.glyphRun(text, 1, {
      direction: rtl ? TextDirection.Rtl : TextDirection.Ltr,
      missingGlyphs: MissingGlyphPolicy.Notdef,
    });
    if (cache.size > RUN_CACHE) {
      let drop = Math.floor(RUN_CACHE / 10);
      for (const old of cache.keys()) {
        if (drop-- <= 0) break;
        cache.delete(old);
      }
    }
    cache.set(key, unit);
  }
  return {
    ...unit,
    glyphs: unit.glyphs.map(g => ({ ...g, x: g.x * size, y: g.y * size })),
    width: unit.width * size,
  };
}

/**
 * BT … ET for the piece. The page is drawn in layout pixels with y downwards, so the text matrix
 * flips y back up; italic adds a slant.
 */
export function textRunOps(spec: TextRunSpec): { ops: string; scale: number } {
  const text = withKashida(spec.text, spec.kashida);
  const run = shaped(spec.font, text, spec.rtl, spec.size);
  const extra = addedSpacing(text, spec.letterSpacing, spec.wordSpacing);
  const room = spec.width - extra;
  let scale = run.width > 0 && room > 0 ? room / run.width : 1;
  scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
  const placed = spaced(run, spec, scale);
  const tz = Math.abs(scale - 1) > 0.0005 ? `${n(Math.round(scale * 10000) / 100)} Tz ` : '';
  const ops =
    `BT ${spec.resource} ${n(spec.size)} Tf ${tz}${fillColor(spec.color)} ` +
    `1 0 ${spec.italic ? OBLIQUE : 0} -1 ${n(spec.x)} ${n(spec.baseline)} Tm ` +
    `${spec.font.operatorsFor(placed, spec.size)} ET`;
  return { ops, scale };
}
