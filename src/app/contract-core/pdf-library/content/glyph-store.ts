/**
 * Extracted glyphs as a struct of arrays: corner and origin coordinates, size and angle in one
 * Float64Array, text and font names in parallel arrays. Layout and search read the numbers
 * directly; `TextGlyph` objects are only made when a caller asks for them.
 */
import type { Point, Quad } from '../types/content-geometry.types';
import type { TextGlyph } from '../types/content-text.types';
import { STRIDE, ORIGIN, SIZE, ANGLE } from '../constants/content-2.constants';

const SPACE = 1;
const RECOVERED = 2;
const VISUAL_ORDER = 4;

export class GlyphStore {
  count = 0;
  data: Float64Array;
  items: Int32Array;
  flags: Uint8Array;
  readonly texts: string[] = [];
  readonly fonts: string[] = [];

  /** `capacity` is the number of glyphs expected; the arrays grow past it. */
  constructor(capacity = 256) {
    const size = Math.max(16, Math.min(1 << 20, Math.ceil(capacity)));
    this.data = new Float64Array(STRIDE * size);
    this.items = new Int32Array(size);
    this.flags = new Uint8Array(size);
  }

  #grow(): void {
    const capacity = this.items.length * 2;
    const data = new Float64Array(capacity * STRIDE);
    data.set(this.data);
    this.data = data;
    const items = new Int32Array(capacity);
    items.set(this.items);
    this.items = items;
    const flags = new Uint8Array(capacity);
    flags.set(this.flags);
    this.flags = flags;
  }

  /** Appends a glyph; `corners` are the 8 quad coordinates followed by the origin. */
  push(
    text: string,
    font: string,
    item: number,
    isSpace: boolean,
    recovered: boolean,
    corners: ArrayLike<number>,
    size: number,
    angle: number,
    visualOrder = false
  ): number {
    if (this.count === this.items.length) this.#grow();
    const i = this.count++;
    const at = i * STRIDE;
    const data = this.data;
    for (let k = 0; k < 10; k++) data[at + k] = corners[k];
    data[at + SIZE] = size;
    data[at + ANGLE] = angle;
    this.texts[i] = text;
    this.fonts[i] = font;
    this.items[i] = item;
    this.flags[i] =
      (isSpace ? SPACE : 0) | (recovered ? RECOVERED : 0) | (visualOrder ? VISUAL_ORDER : 0);
    return i;
  }

  isSpace(i: number): boolean {
    return (this.flags[i] & SPACE) !== 0;
  }

  isRecovered(i: number): boolean {
    return (this.flags[i] & RECOVERED) !== 0;
  }

  /** The glyph's text is several right-to-left characters in visual order. */
  isVisualOrder(i: number): boolean {
    return (this.flags[i] & VISUAL_ORDER) !== 0;
  }

  size(i: number): number {
    return this.data[i * STRIDE + SIZE];
  }

  angle(i: number): number {
    return this.data[i * STRIDE + ANGLE];
  }

  quad(i: number): Quad {
    const d = this.data;
    const at = i * STRIDE;
    return [
      { x: d[at], y: d[at + 1] },
      { x: d[at + 2], y: d[at + 3] },
      { x: d[at + 4], y: d[at + 5] },
      { x: d[at + 6], y: d[at + 7] },
    ];
  }

  origin(i: number): Point {
    return { x: this.data[i * STRIDE + ORIGIN], y: this.data[i * STRIDE + ORIGIN + 1] };
  }

  glyph(i: number): TextGlyph {
    return {
      text: this.texts[i],
      quad: this.quad(i),
      origin: this.origin(i),
      size: this.size(i),
      angle: this.angle(i),
      fontName: this.fonts[i],
      item: this.items[i],
      isSpace: this.isSpace(i),
      recovered: this.isRecovered(i) || undefined,
      visualOrder: this.isVisualOrder(i) || undefined,
    };
  }

  toGlyphs(): TextGlyph[] {
    const out: TextGlyph[] = new Array<TextGlyph>(this.count);
    for (let i = 0; i < this.count; i++) out[i] = this.glyph(i);
    return out;
  }

  static from(glyphs: readonly TextGlyph[]): GlyphStore {
    const store = new GlyphStore();
    const corners = new Float64Array(10);
    for (const g of glyphs) {
      g.quad.forEach((p, k) => {
        corners[k * 2] = p.x;
        corners[k * 2 + 1] = p.y;
      });
      corners[ORIGIN] = g.origin.x;
      corners[ORIGIN + 1] = g.origin.y;
      store.push(
        g.text,
        g.fontName,
        g.item,
        g.isSpace,
        !!g.recovered,
        corners,
        g.size,
        g.angle,
        !!g.visualOrder
      );
    }
    return store;
  }
}
