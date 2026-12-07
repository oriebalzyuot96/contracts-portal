/**
 * What a page puts on paper: its visible text, pictures, drawn shapes and annotations, found by
 * running its content. Used to tell blank pages from pages with something on them and to find
 * where a page's content lies. Marks are in points on the shown page (top-left origin).
 */
import { apply, quadBounds, viewMatrix } from '../content/geometry';
import {
  ContentInterpreter,
  contentBytes,
  initialState,
  RunContext,
} from '../content/interpreter';
import { parseContent } from '../content/lexer';
import type { ContentOp } from '../types/content-lexer.types';
import { PdfArray, PdfDict, PdfName, PdfNumber } from '../objects';
import type { PdfPage } from '../page';
import { shownBoxSize } from './page-layout';
import { union } from './page-ink-rules';
import { MAX_INK_MARKS } from '../constants/tools-3.constants';
import { type InkKind } from '../types/tools-ink-kind.types';
import { type InkMark } from '../models/tools-ink-mark.model';
import { type PageInk } from '../models/tools-page-ink.model';
import { visibleBox } from './page-geometry';

const WHITE_FLOOR = 0.99;
const FILL_WHITE = 1;
const STROKE_WHITE = 2;
const FILLS = /[fFBb]/;
const STROKES = /[SsBb]/;
const SKIPPED_ANNOTATIONS = new Set(['Link', 'Popup']);
const HIDDEN_FLAGS = 2 | 32;
const GRAY_SPACES = new Set(['DeviceGray', 'CalGray', 'G']);

function numbers(op: ContentOp): number[] {
  return op.operands.filter((o): o is PdfNumber => o instanceof PdfNumber).map(o => o.value);
}

/** Per operator: bit 1 when the fill colour is white, bit 2 when the stroke colour is white. */
export function whiteness(ops: readonly ContentOp[]): Uint8Array {
  const out = new Uint8Array(ops.length);
  let fill = false;
  let stroke = false;
  let fillSpace = 'DeviceGray';
  let strokeSpace = 'DeviceGray';
  const stack: [boolean, boolean, string, string][] = [];
  const isWhite = (values: number[], space: string): boolean => {
    if (values.length === 1) return GRAY_SPACES.has(space) && values[0] >= WHITE_FLOOR;
    if (values.length === 3) return values.every(v => v >= WHITE_FLOOR);
    if (values.length === 4) return values.every(v => v <= 1 - WHITE_FLOOR);
    return false;
  };
  ops.forEach((operation, i) => {
    switch (operation.op) {
      case 'q':
        stack.push([fill, stroke, fillSpace, strokeSpace]);
        break;
      case 'Q': {
        const saved = stack.pop();
        if (saved) [fill, stroke, fillSpace, strokeSpace] = saved;
        break;
      }
      case 'g':
        fill = isWhite(numbers(operation), 'DeviceGray');
        fillSpace = 'DeviceGray';
        break;
      case 'G':
        stroke = isWhite(numbers(operation), 'DeviceGray');
        strokeSpace = 'DeviceGray';
        break;
      case 'rg':
        fill = isWhite(numbers(operation), 'DeviceRGB');
        fillSpace = 'DeviceRGB';
        break;
      case 'RG':
        stroke = isWhite(numbers(operation), 'DeviceRGB');
        strokeSpace = 'DeviceRGB';
        break;
      case 'k': {
        const values = numbers(operation);
        fill = values.length === 4 && isWhite(values, 'DeviceCMYK');
        fillSpace = 'DeviceCMYK';
        break;
      }
      case 'K': {
        const values = numbers(operation);
        stroke = values.length === 4 && isWhite(values, 'DeviceCMYK');
        strokeSpace = 'DeviceCMYK';
        break;
      }
      case 'cs': {
        fillSpace = (operation.operands[0] as PdfName | undefined)?.value ?? '';
        fill = false;
        break;
      }
      case 'CS': {
        strokeSpace = (operation.operands[0] as PdfName | undefined)?.value ?? '';
        stroke = false;
        break;
      }
      case 'sc':
      case 'scn':
        fill = isWhite(numbers(operation), fillSpace);
        break;
      case 'SC':
      case 'SCN':
        stroke = isWhite(numbers(operation), strokeSpace);
        break;
    }
    out[i] = (fill ? FILL_WHITE : 0) | (stroke ? STROKE_WHITE : 0);
  });
  return out;
}

function countDrawingAnnotations(page: PdfPage): number {
  const annots = page.node.lookupMaybe('Annots', PdfArray);
  if (!annots) return 0;
  let count = 0;
  for (const item of annots.asArray()) {
    const annot = page.context.lookupMaybe(item, PdfDict);
    if (!annot) continue;
    const subtype = annot.name('Subtype');
    if (subtype && SKIPPED_ANNOTATIONS.has(subtype)) continue;
    const flags = annot.lookupMaybe('F', PdfNumber)?.value ?? 0;
    if (flags & HIDDEN_FLAGS) continue;
    if (annot.get('AP') !== undefined) count++;
  }
  return count;
}

/**
 * Reads one page. Stops once more than {@link MAX_INK_MARKS} marks are seen (the page is plainly
 * not blank) unless `whole` asks for every mark's extent.
 */
export function scanPageInk(page: PdfPage, index: number, whole = false): PageInk {
  page.flushDrawing();
  const box = visibleBox(page);
  const angle = page.getRotation().angle;
  const view = viewMatrix(box, angle);
  const shown = shownBoxSize(box, angle);
  const bytes = contentBytes(page.node.get('Contents'), o => page.context.lookup(o));
  const parsed = parseContent(bytes);
  const colours = whiteness(parsed.ops);
  const marks: InkMark[] = [];
  let bounds: InkMark | null = null;
  let saturated = false;
  const ctx = new RunContext();

  const add = (kind: InkKind, corners: readonly { x: number; y: number }[]): void => {
    const rect = quadBounds(corners.map(p => apply(view, p.x, p.y)));
    const inside =
      rect.x < shown.width && rect.y < shown.height && rect.x + rect.width > 0 && rect.y + rect.height > 0;
    if (!inside) return;
    const mark: InkMark = { kind, x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    bounds = union(bounds, mark);
    if (marks.length < MAX_INK_MARKS) marks.push(mark);
    else {
      saturated = true;
      if (!whole) ctx.stopped = true;
    }
  };
  const corners = (r: { x: number; y: number; width: number; height: number }) => [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x + r.width, y: r.y + r.height },
    { x: r.x, y: r.y + r.height },
  ];

  new ContentInterpreter(
    page.resources(),
    initialState(),
    {
      show: event => {
        if (event.state.renderMode === 3) return;
        const white = ctx.depth === 0 && event.state.renderMode !== 1 && colours[event.opIndex] & FILL_WHITE;
        if (white) return;
        const points: { x: number; y: number }[] = [];
        for (const glyph of event.glyphs) {
          if (glyph.isSpace || (glyph.unicode !== '' && glyph.unicode.trim() === '')) continue;
          points.push(...glyph.quad);
        }
        if (points.length) add('text', points);
      },
      image: event => add('image', event.quad),
      path: event => {
        if (event.paint === 'n') return;
        const mask = ctx.depth === 0 ? colours[event.opIndex] : 0;
        const filled = FILLS.test(event.paint) && !(mask & FILL_WHITE);
        const stroked = STROKES.test(event.paint) && !(mask & STROKE_WHITE);
        if (!filled && !stroked) return;
        add('path', corners(event.bounds));
      },
      shading: () => add('path', corners({ x: box.x, y: box.y, width: box.width, height: box.height })),
    },
    ctx
  ).run(parsed.ops);

  return {
    index,
    width: shown.width,
    height: shown.height,
    marks,
    annotations: countDrawingAnnotations(page),
    saturated,
    bounds,
  };
}


export * from './page-ink-rules';
export * from '../types/tools-ink-kind.types';
export * from '../models/tools-ink-mark.model';
export * from '../models/tools-page-ink.model';
export * from '../models/tools-blank-options.model';
export * from '../constants/tools-3.constants';
