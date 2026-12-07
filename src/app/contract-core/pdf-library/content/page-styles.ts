/**
 * How a page's text looks, read from its content stream: the fill colour, the font's weight, slant
 * and family, and the thin rules drawn under words (underlines). Boxes are in view space (the crop
 * box's top-left is the origin, y grows down), the same space pdf.js reports text in.
 */
import type { FontDecoder } from './font';
import { IDENTITY } from '../constants/graphics.constants';
import { PdfArray, PdfDict, PdfName, PdfNumber, type PdfObject } from '../objects';
import type { PdfPage, Rect } from '../page';
import { apply, viewMatrix, type Matrix } from './geometry';
import { ContentInterpreter, contentBytes, initialState, parseFormOps, RunContext, runForm } from './interpreter';
import type { ContentVisitor, ShownGlyph } from '../types/content-interpreter.types';
import { parseContent, type ContentOp } from './lexer';
import { classifyPath } from './page-shapes';
import { type PageShape } from '../models/content-page-shape.model';
import type { FontLook } from '../models/content-font-look.model';
import type { GlyphAdvances, StyledSpan } from '../models/content-styled-span.model';
import type { PageStyles } from '../models/content-page-styles.model';
import type { PaintColors } from '../models/content-paint-colors.model';
import type { Rule } from '../models/content-rule.model';

const SHOW_OPS = new Set(['Tj', 'TJ', "'", '"']);
const FILL_OPS = new Set(['f', 'F', 'f*', 'B', 'B*', 'b', 'b*']);
const STROKE_OPS = new Set(['S', 's', 'B', 'B*', 'b', 'b*']);
const MAX_RULE_THICKNESS = 2.5;
const MIN_RULE_LENGTH = 3;
/** Room for anti-aliased edges around a stroke, in points. */
const STROKE_MARGIN = 0.75;

const byte = (v: number): string =>
  Math.round(Math.min(1, Math.max(0, v)) * 255)
    .toString(16)
    .padStart(2, '0');
const hex = (r: number, g: number, b: number): string => `${byte(r)}${byte(g)}${byte(b)}`;

/** A colour operator's operands as RGB hex, by how many numbers it has; null for patterns and the like. */
function colorOf(operands: readonly PdfObject[]): string | null {
  const values = operands.filter((o): o is PdfNumber => o instanceof PdfNumber).map(o => o.value);
  if (values.length !== operands.length) return null;
  if (values.length === 1) return hex(values[0], values[0], values[0]);
  if (values.length === 3) return hex(values[0], values[1], values[2]);
  if (values.length === 4) {
    const [c, m, y, k] = values;
    return hex((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));
  }
  return null;
}

/** The colour as it looks on white paper at an opacity: Word text has no opacity of its own. */
function onWhite(color: string | null, alpha: number): string | null {
  if (!color || alpha >= 1) return color;
  const a = Math.max(0, alpha);
  const mix = (at: number) => (parseInt(color.slice(at, at + 2), 16) / 255) * a + (1 - a);
  return hex(mix(0), mix(2), mix(4));
}
/** The fill and stroke colours in force at every operator that shows text or paints a path. */
function paintColors(ops: readonly ContentOp[], resources?: PdfDict, alpha = 1): Map<number, PaintColors> {
  const states = resources?.lookupMaybe('ExtGState', PdfDict);
  const at = new Map<number, PaintColors>();
  const stack: PaintColors[] = [];
  let state: PaintColors = { fill: '000000', stroke: '000000', width: 1, alpha };
  ops.forEach((operation, index) => {
    const { op, operands } = operation;
    switch (op) {
      case 'q':
        if (stack.length < 256) stack.push({ ...state });
        return;
      case 'Q':
        state = stack.pop() ?? state;
        return;
      case 'g':
      case 'rg':
      case 'k':
        state.fill = colorOf(operands);
        return;
      case 'w':
        state.width = operands[0] instanceof PdfNumber ? operands[0].value : 1;
        return;
      case 'G':
      case 'RG':
      case 'K':
        state.stroke = colorOf(operands);
        return;
      case 'sc':
      case 'scn':
        state.fill = colorOf(operands);
        return;
      case 'SC':
      case 'SCN':
        state.stroke = colorOf(operands);
        return;
      case 'gs': {
        const name = operands[0] instanceof PdfName ? operands[0].value : '';
        const params = name ? states?.lookupMaybe(name, PdfDict) : undefined;
        const ca = params?.number('ca');
        const lineWidth = params?.number('LW');
        // A form paints as a group, composited at the opacity in force where it is drawn.
        if (ca !== undefined) state.alpha = alpha * ca;
        if (lineWidth !== undefined) state.width = lineWidth;
        return;
      }
      case 'cs':
        state.fill = '000000';
        return;
      case 'CS':
        state.stroke = '000000';
        return;
    }
    if (op === 'Do' || SHOW_OPS.has(op) || FILL_OPS.has(op) || STROKE_OPS.has(op)) at.set(index, { ...state });
  });
  return at;
}

const BOLD_NAME = /bold|black|heavy|semibold|demi|(^|[-,_\s])bd($|[-,_\s])/i;
const ITALIC_NAME = /italic|oblique|(^|[-,_\s])it($|[-,_\s])/i;
const STYLE_WORDS =
  /[-,_ ]?(bold|italic|oblique|regular|roman|normal|light|medium|semibold|black|heavy|demi|condensed|narrow|mt|ps|psmt|std|pro)\b/gi;
const SERIF_NAME =
  /times|georgia|cambria|garamond|palatino|book ?antiqua|constantia|serif(?!.*sans)|amiri|naskh|traditional arabic|simplified arabic|sakkal|andalus|scheherazade/i;
const MONO_NAME = /courier|consolas|lucida console|monospace|mono\b|menlo/i;

const looks = new WeakMap<FontDecoder, FontLook>();

/** Weight, slant and family of a font, from its name and its descriptor's flags. */
export function fontLook(font: FontDecoder | null): FontLook {
  if (!font) return { family: '', fontClass: 'sans', bold: false, italic: false };
  const cached = looks.get(font);
  if (cached) return cached;
  const name = font.baseFont;
  let descriptor = font.dict.lookupMaybe('FontDescriptor', PdfDict);
  if (!descriptor) {
    descriptor = font.dict
      .lookupMaybe('DescendantFonts', PdfArray)
      ?.lookupMaybe(0, PdfDict)
      ?.lookupMaybe('FontDescriptor', PdfDict);
  }
  const flags = descriptor?.number('Flags') ?? 0;
  const weight = descriptor?.number('FontWeight') ?? 0;
  const angle = descriptor?.number('ItalicAngle') ?? 0;
  const spaced = name.replace(/([a-z])([A-Z])/g, '$1 $2');
  const look: FontLook = {
    family: spaced.replace(STYLE_WORDS, '').replace(/[-,_]+/g, ' ').replace(/\s+/g, ' ').trim(),
    fontClass:
      flags & 1 || MONO_NAME.test(name) ? 'mono' : flags & 2 || SERIF_NAME.test(name) ? 'serif' : 'sans',
    bold: BOLD_NAME.test(name) || !!(flags & 0x40000) || weight >= 600,
    italic: ITALIC_NAME.test(name) || !!(flags & 0x40) || angle !== 0,
  };
  looks.set(font, look);
  return look;
}

function unionBox(points: readonly { x: number; y: number }[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
const LAST_LATIN = 0x24f;

/** The advances of the glyphs that claim one Latin letter, digit or sign; undefined when the text has none. */
function latinAdvances(glyphs: readonly ShownGlyph[], view: Matrix): GlyphAdvances | undefined {
  let text = '';
  const x: number[] = [];
  const advance: number[] = [];
  for (const glyph of glyphs) {
    if (glyph.unicode.length !== 1 || glyph.unicode.charCodeAt(0) > LAST_LATIN) continue;
    const corners = glyph.quad.map(p => apply(view, p.x, p.y).x);
    text += glyph.unicode;
    x.push((Math.min(...corners) + Math.max(...corners)) / 2);
    advance.push(glyph.width);
  }
  return text ? { text, x, advance } : undefined;
}

/**
 * Reads the look of a page's text and which thin rules are underlines. A rule is an underline when
 * the spans just above it fill most of its length; a rule with little text over it (a header line)
 * is left alone. Forms are entered: their text, shapes and images are read like the page's own, with
 * the colours of the form's own operators; a rule inside a form is never an underline, since the
 * ranges that drop underlines address the page's operators.
 */
export function readPageStyles(page: PdfPage): PageStyles {
  page.flushDrawing();
  const parsed = parseContent(contentBytes(page.node.get('Contents'), o => page.context.lookup(o)));
  let colors = paintColors(parsed.ops, page.resources());
  const view = viewMatrix(page.getCropBox(), page.getRotation().angle);
  const spans: StyledSpan[] = [];
  const rules: Rule[] = [];
  const painted: [number, number][] = [];
  let others = 0;
  let opaque = 0;
  let formDepth = 0;
  let formPaths = 0;
  let resources = page.resources();
  const ctx = new RunContext();
  let largestImage = 0;
  const images: Rect[] = [];
  const shapes: { shape: PageShape; start: number }[] = [];
  const complex: Rect[] = [];
  const crop = page.getCropBox();
  const pageArea = Math.max(1, crop.width * crop.height);
  const visitor: ContentVisitor = {
      form: event => {
        const parent = resources;
        const outer = colors;
        resources = event.stream.dict.lookupMaybe('Resources', PdfDict) ?? parent;
        colors = paintColors(parseFormOps(event.stream, ctx), resources, outer.get(event.opIndex)?.alpha ?? 1);
        formDepth++;
        try {
          runForm(event.stream, event.state, parent, visitor, ctx);
        } finally {
          formDepth--;
          resources = parent;
          colors = outer;
        }
        return false;
      },
      shading: () => {
        others++;
        opaque++;
      },
      image: event => {
        others++;
        const box = unionBox(event.quad.map(p => apply(view, p.x, p.y)));
        largestImage = Math.max(largestImage, (box.width * box.height) / pageArea);
        images.push(box);
      },
      show: event => {
        const glyphs = event.glyphs.filter(g => !g.isSpace && g.unicode.trim());
        if (!glyphs.length) return;
        const points = glyphs.flatMap(g => g.quad.map(p => apply(view, p.x, p.y)));
        const clusters = glyphs
          .filter(g => [...g.unicode.normalize('NFKC')].length > 1)
          .map(g => ({ box: unionBox(g.quad.map(p => apply(view, p.x, p.y))), text: g.unicode }));
      const advances = latinAdvances(glyphs, view);
      spans.push({
          ...(clusters.length ? { clusters } : {}),
          ...(advances ? { advances } : {}),
        ...(event.state.renderMode === 3 ? { hidden: true } : {}),
          box: unionBox(points),
          text: glyphs.map(g => g.unicode).join(''),
          size: glyphs[0].size,
          color: onWhite(colors.get(event.opIndex)?.fill ?? '000000', colors.get(event.opIndex)?.alpha ?? 1),
          look: fontLook(event.state.font),
          underline: false,
        });
      },
      path: event => {
        if (event.clip && event.paint === 'n') return;
        const colour = colors.get(event.opIndex);
        const fills = FILL_OPS.has(event.paint);
        const strokes = STROKE_OPS.has(event.paint);
        if (!fills && !strokes) return;
        const box = unionBox(event.subpaths.flat().map(p => apply(view, p.x, p.y)));
        if (formDepth === 0) painted.push([event.startIndex, event.opIndex]);
        else formPaths++;
        const scale = Math.sqrt(Math.abs(event.ctm[0] * event.ctm[3] - event.ctm[1] * event.ctm[2])) || 1;
        const classified = classifyPath(
          event.subpaths.map(sub => sub.map(p => apply(view, p.x, p.y))),
          fills,
          strokes,
          { fill: colour?.fill ?? null, stroke: colour?.stroke ?? null, width: (colour?.width ?? 1) * scale }
        );
        for (const shape of classified.shapes) shapes.push(
          formDepth === 0 && !classified.complex.length
            ? { shape: { ...shape, range: [event.startIndex, event.opIndex] },
                start: event.startIndex,
              }
            : formDepth === 0 ? { shape, start: event.startIndex }
              : { shape, start: -1 });
        // A stroke reaches half its width (and its round caps) past the path it follows.
        const reach = strokes ? ((colour?.width ?? 1) * scale) / 2 + STROKE_MARGIN : 0;
        complex.push(
          ...classified.complex.map(area =>
            reach
              ? { x: area.x - reach, y: area.y - reach, width: area.width + reach * 2, height: area.height + reach * 2 }
              : area
          )
        );
        if (formDepth > 0 || box.width < MIN_RULE_LENGTH || box.height > MAX_RULE_THICKNESS) return;
        if (!colour || (fills ? colour.fill : colour.stroke) === null) return;
        rules.push({ box, range: [event.startIndex, event.opIndex] });
      },
  };
  new ContentInterpreter(resources, initialState(IDENTITY), visitor, ctx).run(parsed.ops);

  const underlineRanges: [number, number][] = [];
  for (const rule of rules) {
    const under = spans.filter(span => sitsAbove(span, rule.box));
    if (!under.length) continue;
    const covered = under.reduce((sum, span) => sum + overlapX(span.box, rule.box), 0);
    const reachLeft = Math.min(...under.map(span => span.box.x));
    const reachRight = Math.max(...under.map(span => span.box.x + span.box.width));
    const slack = under[0].size;
    if (
      covered < rule.box.width * 0.8 ||
      rule.box.x < reachLeft - slack ||
      rule.box.x + rule.box.width > reachRight + slack
    )
      continue;
    for (const span of under) span.underline = true;
    underlineRanges.push(rule.range);
  }
  const underlined = new Set(underlineRanges.map(([start]) => start));
  const graphicPaths = painted.filter(([from]) => !underlined.has(from));
  return {
    spans,
    underlineRanges,
    graphics: others + graphicPaths.length + formPaths,
    largestImage,
    images,
    shapes: shapes.filter(({ start }) => !underlined.has(start)).map(({ shape }) => shape),
    complex,
    opaque,
  };
}

function overlapX(a: Rect, b: Rect): number {
  return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
}

/** The rule lies in the strip right under the span's baseline, inside its horizontal reach. */
function sitsAbove(span: StyledSpan, rule: Rect): boolean {
  const bottom = span.box.y + span.box.height;
  const baseline = bottom - span.size * 0.22;
  const top = rule.y;
  return (
    top >= baseline - span.size * 0.1 &&
    top <= bottom + span.size * 0.3 &&
    overlapX(span.box, rule) > 0
  );
}
