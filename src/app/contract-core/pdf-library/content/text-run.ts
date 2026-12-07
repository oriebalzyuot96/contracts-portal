/** Glyph placement for one text-showing operator: the text rendering matrix is computed once per run. */
import { multiply, type Matrix } from '../graphics';
import type { FontDecoder } from './font';
import type { Point, Quad } from '../types/content-geometry.types';
import type { GlyphSink, GraphicsState, ShownGlyph } from '../types/content-interpreter.types';
import { CONTENT_LIMITS } from '../constants/content-4.constants';
import type { RunContext } from './run-context';

/** Width (per unit font size) a glyph without one gets for hit-testing, so it cannot slip past a redaction. */
const MIN_HIT_WIDTH = 0.5;

/** Places the glyphs of one text-showing operator; with a sink, glyphs go there instead of the result. */
export function placeRun(
  s: Readonly<GraphicsState>,
  font: FontDecoder,
  tm0: Matrix,
  elements: readonly (Uint8Array | number)[],
  ctx: RunContext,
  sink: GlyphSink | undefined,
  corners: Float64Array
): { glyphs: ShownGlyph[]; tm: Matrix } {
  const vertical = font.vertical;
  const [a, b, c, d, e, f] = multiply(tm0, s.ctm);
  const size = s.fontSize;
  const th = s.hScale;
  const sx = size * th;
  const rise = s.rise;
  const glyphSize = Math.abs(size) * Math.hypot(c, d);
  const runAngle = (Math.atan2(b, a) * 180) / Math.PI;
  const flipped = runAngle > 0 ? runAngle - 180 : runAngle + 180;
  const tmAngle = (Math.atan2(tm0[1], tm0[0]) * 180) / Math.PI;
  const { ascent, descent } = font;
  const glyphs: ShownGlyph[] = [];
  let x = 0;
  let y = 0;
  const point = (u: number, v: number): Point => {
    const px = sx * u + x;
    const py = size * v + y + rise;
    return { x: a * px + c * py + e, y: b * px + d * py + f };
  };
  for (let elementIndex = 0; elementIndex < elements.length && !ctx.stopped; elementIndex++) {
    const element = elements[elementIndex];
    if (typeof element === 'number') {
      const shift = (-element / 1000) * size;
      if (vertical) y += shift;
      else x += shift * th;
      continue;
    }
    let offset = 0;
    for (const glyph of font.decode(element)) {
      if (++ctx.glyphs > CONTENT_LIMITS.maxGlyphs) {
        ctx.warn(`Stopped after ${CONTENT_LIMITS.maxGlyphs} glyphs`);
        ctx.stopped = true;
        break;
      }
      const x0 = vertical ? -glyph.vOrigin[0] : 0;
      const y0 = vertical ? -glyph.vOrigin[1] : 0;
      const width = glyph.width;
      const u0 = sx * x0 + x;
      const u1 = sx * (x0 + width) + x;
      const vb = size * (y0 + descent) + y + rise;
      const vt = size * (y0 + ascent) + y + rise;
      const vo = size * y0 + y + rise;
      const along = width * sx;
      const angle = along > 0 ? runAngle : along < 0 ? flipped : tmAngle;
      if (sink) {
        corners[0] = a * u0 + c * vb + e;
        corners[1] = b * u0 + d * vb + f;
        corners[2] = a * u1 + c * vb + e;
        corners[3] = b * u1 + d * vb + f;
        corners[4] = a * u1 + c * vt + e;
        corners[5] = b * u1 + d * vt + f;
        corners[6] = a * u0 + c * vt + e;
        corners[7] = b * u0 + d * vt + f;
        corners[8] = a * u0 + c * vo + e;
        corners[9] = b * u0 + d * vo + f;
        sink.glyph(glyph, corners, glyphSize, angle);
      } else {
        const quad: Quad = [
          { x: a * u0 + c * vb + e, y: b * u0 + d * vb + f },
          { x: a * u1 + c * vb + e, y: b * u1 + d * vb + f },
          { x: a * u1 + c * vt + e, y: b * u1 + d * vt + f },
          { x: a * u0 + c * vt + e, y: b * u0 + d * vt + f },
        ];
        glyphs.push({
          code: glyph.code,
          length: glyph.length,
          unicode: glyph.unicode,
          width,
          vAdvance: glyph.vAdvance,
          vOrigin: glyph.vOrigin,
          isSpace: glyph.isSpace,
          recovered: glyph.recovered,
          quad,
          hitQuad:
            width > 0
              ? undefined
              : [
                  quad[0],
                  point(x0 + MIN_HIT_WIDTH, y0 + descent),
                  point(x0 + MIN_HIT_WIDTH, y0 + ascent),
                  quad[3],
                ],
          origin: { x: a * u0 + c * vo + e, y: b * u0 + d * vo + f },
          size: glyphSize,
          element: elementIndex,
          byteOffset: offset,
          angle,
        });
      }
      offset += glyph.length;
      const spacing = s.charSpacing + (glyph.isSpace ? s.wordSpacing : 0);
      if (vertical) y += glyph.vAdvance * size + spacing;
      else x += (width * size + spacing) * th;
    }
  }
  const tm: Matrix =
    x || y
      ? [
          tm0[0],
          tm0[1],
          tm0[2],
          tm0[3],
          x * tm0[0] + y * tm0[2] + tm0[4],
          x * tm0[1] + y * tm0[3] + tm0[5],
        ]
      : tm0;
  return { glyphs, tm };
}
