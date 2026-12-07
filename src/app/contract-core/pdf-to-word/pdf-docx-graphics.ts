import type { PageShape } from '@contract-core/pdf-library/models/content-page-shape.model';
import type { PageStyles } from '@contract-core/pdf-library/models/content-page-styles.model';
import type { PictureCrop } from './pdf-docx-background';
import { findRuledTables } from './pdf-docx-ruled';
import type { DocxShape, DocxSourceLine } from './pdf-docx.types';

/** A page with more parts than this is kept as one picture instead. */
export const MAX_PAGE_PARTS = 40;
export const MAX_PAGE_SHAPES = 3000;
const SCAN_SHARE = 0.8;
const PHOTO_SHARE = 0.1;
/** A cut-out this much covered by raster images is a photo or screenshot, which JPEG stores several times smaller than PNG. */
const RASTER_SHARE = 0.5;
const MERGE_GAP = 3;
/** When there are more cut-outs than the cap, rasterize the whole page only if their union covers at least this share of the page. */
const MIN_WHOLE_COVER = 0.45;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const overlaps = (a: Box, b: Box, gap = 0): boolean =>
  a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;

const inside = (inner: Box, outer: Box, slack = 1): boolean =>
  inner.x >= outer.x - slack &&
  inner.y >= outer.y - slack &&
  inner.x + inner.width <= outer.x + outer.width + slack &&
  inner.y + inner.height <= outer.y + outer.height + slack;

function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

/** Touching boxes, including a chain of neighbours, become one. A grid finds the neighbours. */
function merged(boxes: readonly Box[]): Box[] {
  const count = boxes.length;
  if (count < 2) return [...boxes];
  const parent = boxes.map((_, index) => index);
  const find = (index: number): number => (parent[index] === index ? index : (parent[index] = find(parent[index])));
  const cell = Math.max(MERGE_GAP, 1);
  const grid = new Map<string, number[]>();
  const oversized: number[] = [];
  boxes.forEach((box, index) => {
    const x0 = Math.floor(box.x / cell);
    const y0 = Math.floor(box.y / cell);
    const x1 = Math.floor((box.x + box.width) / cell);
    const y1 = Math.floor((box.y + box.height) / cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 64) {
      oversized.push(index);
      return;
    }
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const key = `${x},${y}`;
        const list = grid.get(key);
        if (list) list.push(index);
        else grid.set(key, [index]);
      }
  });
  const join = (left: number, right: number): void => {
    const a = find(left);
    const b = find(right);
    if (a !== b) parent[a] = b;
  };
  boxes.forEach((box, index) => {
    const x0 = Math.floor((box.x - MERGE_GAP) / cell);
    const y0 = Math.floor((box.y - MERGE_GAP) / cell);
    const x1 = Math.floor((box.x + box.width + MERGE_GAP) / cell);
    const y1 = Math.floor((box.y + box.height + MERGE_GAP) / cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 64) {
      const seen = new Set<number>();
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++)
          for (const other of grid.get(`${x},${y}`) ?? []) {
            if (other <= index || seen.has(other)) continue;
            seen.add(other);
            if (overlaps(box, boxes[other], MERGE_GAP)) join(index, other);
          }
    }
    for (const other of oversized) if (other !== index && overlaps(box, boxes[other], MERGE_GAP)) join(index, other);
  });
  const groups = new Map<number, { box: Box; order: number }>();
  boxes.forEach((box, index) => {
    const root = find(index);
    const have = groups.get(root);
    if (!have) groups.set(root, { box, order: index });
    else groups.set(root, { box: union(have.box, box), order: have.order });
  });
  return [...groups.values()].sort((a, b) => a.order - b.order).map(group => group.box);
}

function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** How much of the box the images cover, from 0 to 1. */
export function rasterShare(box: Box, images: readonly Box[]): number {
  const area = box.width * box.height;
  if (area <= 0) return 0;
  return Math.min(1, images.reduce((sum, image) => sum + overlapArea(box, image), 0) / area);
}

/** The part of the box that lies on the page: a picture is cut from the page, so it cannot start before its edge. */
function onPage(box: Box, page: { width: number; height: number }): Box {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  return { x, y, width: Math.min(page.width, box.x + box.width) - x, height: Math.min(page.height, box.y + box.height) - y };
}

export interface GraphicsPlan {
  /** The page is kept as one picture of all its graphics. */
  readonly whole: boolean;
  /** Areas to cut out of the page picture, with whether text runs over them. */
  readonly crops: readonly (PictureCrop & { readonly behind: boolean })[];
  readonly shapes: readonly DocxShape[];
  /**
   * The operators that paint the shapes the page keeps as shapes and that reach into a cut-out
   * area, for the page to be drawn without them: the area's picture would otherwise show them a
   * second time, under the table that draws them, and keep them where they were when the table moves.
   */
  readonly drop?: readonly (readonly [number, number])[];
}

const shapeOf = ({ box, fill, stroke, strokeWidth, line }: PageShape): DocxShape => ({
  x: box.x,
  y: box.y,
  width: box.width,
  height: box.height,
  fill,
  stroke,
  strokeWidth,
  line,
});

/**
 * The shapes inside a cut-out area that draw a table holding text. A picture that text runs over
 * is a backdrop (a watermark); a grid ruled across it belongs to the text, not to the picture, and
 * left in the picture it would stay behind as lines when the text moves.
 */
function gridOverBackdrop(shapes: readonly DocxShape[], within: (shape: DocxShape) => Box | undefined, lines: readonly DocxSourceLine[]): Set<DocxShape> {
  const backdrop = (shape: DocxShape): boolean => {
    const cut = within(shape);
    return !!cut && lines.some(line => overlaps(line, cut));
  };
  const hidden = shapes.filter(backdrop);
  if (!hidden.length || shapes.length > MAX_PAGE_SHAPES) return new Set();
  const candidates = shapes.filter(shape => !within(shape) || backdrop(shape));
  const owned = findRuledTables(
    candidates,
    lines.filter(line => line.text.trim())
  )
    .filter(table => table.lines.length > 0)
    .flatMap(table => [...table.owned]);
  const tables = new Set(owned);
  return new Set(hidden.filter(shape => tables.has(shape)));
}

const NONE: GraphicsPlan = { whole: false, crops: [], shapes: [] };

/**
 * What to do with a page's graphics: images and curved art are cut out as pictures at their own
 * places, rectangles and ruled lines become shapes; a page that is a scan, holds forms or
 * shadings, or has too many parts is kept as one picture.
 */
/** The operator ranges that paint nothing but the given shapes: a path that also paints a shape left in place stays. */
function paintedOnlyBy(all: readonly PageShape[], taken: readonly PageShape[]): (readonly [number, number])[] {
  const chosen = new Set(taken);
  const kept = new Set(all.filter(shape => shape.range && !chosen.has(shape)).map(shape => shape.range![0]));
  const ranges = new Map<number, readonly [number, number]>();
  for (const shape of taken) if (shape.range && !kept.has(shape.range[0])) ranges.set(shape.range[0], shape.range);
  return [...ranges.values()];
}

export function planGraphics(styles: PageStyles, page: { width: number; height: number }, lines: readonly DocxSourceLine[]): GraphicsPlan {
  if (!styles.graphics) return NONE;
  const area = Math.max(1, page.width * page.height);
  const mergedCuts = merged([...styles.images, ...styles.complex.filter(box => !styles.images.some(image => inside(box, image)))]);
  let cuts = mergedCuts;
  const drawn = styles.shapes.map(shapeOf);
  const within = (shape: DocxShape): Box | undefined => cuts.find(cut => inside(shape, cut, 2));
  const freed = gridOverBackdrop(drawn, within, lines);
  const shapes = drawn.filter(shape => !within(shape) || freed.has(shape));
  const kept = new Set(shapes);
  let whole =
    !!styles.opaque || styles.largestImage >= SCAN_SHARE || shapes.length > MAX_PAGE_SHAPES;
  if (!whole && mergedCuts.length > MAX_PAGE_PARTS) {
    const cover = mergedCuts.reduce((sum, box) => sum + box.width * box.height, 0) / area;
    if (cover >= MIN_WHOLE_COVER) whole = true;
    else
      cuts = [...mergedCuts].sort((a, b) => b.width * b.height - a.width * b.height).slice(0, MAX_PAGE_PARTS);
  }
  if (whole) return { whole: true, crops: [], shapes: [] };
  const crops = cuts
    .map(box => onPage(box, page))
    .filter(box => box.width >= 1 && box.height >= 1)
    .map(box => {
      const photographic =
        rasterShare(box, styles.images) >= RASTER_SHARE ||
        ((box.width * box.height) / area >= PHOTO_SHARE && styles.images.some(image => overlaps(image, box)));
      return {
        ...box,
        photographic,
        // Rules and icons stay behind the text so re-layed PDF lines are not pushed down by anchored crops.
        behind: !photographic || lines.some(line => overlaps(line, box)),
      };
    });
  return {
    whole: false,
    crops,
    shapes,
    drop: paintedOnlyBy(
      styles.shapes,
      styles.shapes.filter((_, at) => kept.has(drawn[at]) && cuts.some(cut => overlaps(drawn[at], cut)))
    ),
  };
}
