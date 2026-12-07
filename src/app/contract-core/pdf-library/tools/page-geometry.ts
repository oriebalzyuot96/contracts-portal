/**
 * Cropping and resizing pages as they are shown: margins and sizes are in points on the shown page
 * (rotation applied), and the page's boxes, content and annotations are written to match.
 */
import type { Matrix } from '../types/graphics.types';
import { formatNumber, PdfArray, PdfDict } from '../objects';
import type { PdfPage, Rect } from '../page';
import { cropUserBox, pageTurn, resizeLayout, resizeMatrix, shownBoxSize } from './page-layout';
import { type ResizeFit } from '../types/tools-resize-fit.types';
import { type ShownMargins } from '../models/tools-shown-margins.model';

const EXTRA_BOXES = ['TrimBox', 'BleedBox', 'ArtBox'] as const;

/** The part of the page that is shown: its crop box where it lies inside the media box. */
export function visibleBox(page: PdfPage): Rect {
  const crop = page.getCropBox();
  const media = page.getMediaBox();
  const x = Math.max(crop.x, media.x);
  const y = Math.max(crop.y, media.y);
  const right = Math.min(crop.x + crop.width, media.x + media.width);
  const top = Math.min(crop.y + crop.height, media.y + media.height);
  return right > x && top > y ? { x, y, width: right - x, height: top - y } : crop;
}

/** The page's size as shown: crop box, rotation applied. */
export function shownPageSize(page: PdfPage): { width: number; height: number } {
  return shownBoxSize(visibleBox(page), page.getRotation().angle);
}

/**
 * Cuts `margins` (shown points) off a page's sides by moving its crop box. With `permanent` the
 * media box follows and the other page boxes go, so no viewer can show the cut-off area.
 */
export function cropPageShown(page: PdfPage, margins: ShownMargins, permanent: boolean): void {
  const next = cropUserBox(visibleBox(page), page.getRotation().angle, margins);
  page.setCropBox(next.x, next.y, next.width, next.height);
  if (!permanent) return;
  page.setMediaBox(next.x, next.y, next.width, next.height);
  for (const key of EXTRA_BOXES) page.node.delete(key);
}

const sized = (n: number): string => formatNumber(Math.round(n * 10000) / 10000);

function mapRect(values: readonly number[], m: Matrix): number[] {
  const [a, , , d, e, f] = m;
  const [x1, y1, x2, y2] = values;
  return [a * x1 + e, d * y1 + f, a * x2 + e, d * y2 + f];
}

function mapPoints(values: readonly number[], m: Matrix): number[] {
  return values.map((v, i) => (i % 2 === 0 ? m[0] * v + m[4] : m[3] * v + m[5]));
}

function moveAnnotations(page: PdfPage, m: Matrix): void {
  const annots = page.node.lookupMaybe('Annots', PdfArray);
  if (!annots) return;
  for (const item of annots.asArray()) {
    const annot = page.context.lookupMaybe(item, PdfDict);
    if (!annot) continue;
    const rect = annot.lookupMaybe('Rect', PdfArray)?.asNumbers();
    if (rect?.length === 4 && rect.every(Number.isFinite))
      annot.set('Rect', page.context.obj(mapRect(rect, m)));
    const quads = annot.lookupMaybe('QuadPoints', PdfArray)?.asNumbers();
    if (quads?.length && quads.every(Number.isFinite))
      annot.set('QuadPoints', page.context.obj(mapPoints(quads, m)));
  }
}

/** Wraps a page's content so it is clipped to `clip` and moved by `m`. */
function wrapContent(page: PdfPage, clip: Rect, m: Matrix): void {
  const context = page.context;
  const contents = context.lookup(page.node.get('Contents'));
  const parts =
    contents instanceof PdfArray
      ? contents.asArray()
      : page.node.get('Contents') !== undefined
        ? [page.node.get('Contents')!]
        : [];
  const text = (value: string) => new TextEncoder().encode(value);
  const head = [
    'q',
    `${m.map(sized).join(' ')} cm`,
    `${sized(clip.x)} ${sized(clip.y)} ${sized(clip.width)} ${sized(clip.height)} re W n`,
    '',
  ].join('\n');
  const before = context.register(context.flateStream(text(head), {}));
  const after = context.register(context.flateStream(text('\nQ\n'), {}));
  page.replaceContents(context.obj([before, ...parts, after]));
}

/**
 * Puts a page's content on a page of `target` shown size (points): scaled to fit, or at its own
 * size, centred either way. Links and form fields follow the content. The page keeps its rotation.
 */
export function resizePageShown(
  page: PdfPage,
  target: { width: number; height: number },
  fit: ResizeFit
): void {
  page.flushDrawing();
  const box = visibleBox(page);
  const angle = page.getRotation().angle;
  const layout = resizeLayout(shownBoxSize(box, angle), target, fit);
  const turned = pageTurn(angle) % 180 === 90;
  const newBox = {
    x: 0,
    y: 0,
    width: turned ? target.height : target.width,
    height: turned ? target.width : target.height,
  };
  const m = resizeMatrix(box, newBox, angle, layout);
  wrapContent(page, box, m);
  moveAnnotations(page, m);
  page.setMediaBox(0, 0, newBox.width, newBox.height);
  page.setCropBox(0, 0, newBox.width, newBox.height);
  for (const key of EXTRA_BOXES) page.node.delete(key);
}

