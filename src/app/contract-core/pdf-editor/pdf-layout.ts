import type { PdfRect } from './models/geometry-pdf-rect.model';
import { ResizeDir } from './enums/resize-dir.enum';
import { ResizeHandles } from './enums/resize-handles.enum';
import { GRID_STEPS_MM, CANVAS_BACKGROUNDS, FIELD_RADII, DEFAULT_LAYOUT_PREFS } from './constants/layout.constants';
import type { GridStepMm } from './types/layout-grid-step-mm.types';
import type { RulerGuides } from './models/layout-ruler-guides.model';
import type { GuideAxis } from './types/layout-guide-axis.types';
import type { CanvasBackground } from './types/layout-canvas-background.types';
import type { LayoutPrefs } from './models/layout-prefs.model';
import type { StoredLayoutPrefs } from './models/layout-stored-prefs.model';
export { ResizeHandles };
export { ResizeDir };

/** PDF points in `mm` millimetres. */
export function mmToPoints(mm: number): number {
  return (mm / 25.4) * 72;
}

/** The nearest offset that puts one of `edges` on a multiple of `step`. */
function toGrid(edges: readonly number[], step: number): number {
  let offset = 0;
  let closest = Infinity;
  for (const edge of edges) {
    const target = Math.round(edge / step) * step;
    if (Math.abs(target - edge) < closest) {
      closest = Math.abs(target - edge);
      offset = target - edge;
    }
  }
  return offset;
}

/**
 * Moves the rect so its nearer edge on each axis (left or right, top or bottom) sits on the grid.
 * Snapping to a grid always applies, whatever the distance, as in Acrobat.
 */
export function snapToGrid(rect: PdfRect, step: number): { x: number; y: number } {
  if (!(step > 0)) return { x: rect.x, y: rect.y };
  return {
    x: rect.x + toGrid([rect.x, rect.x + rect.width], step),
    y: rect.y + toGrid([rect.y, rect.y + rect.height], step),
  };
}

/** The offset within `threshold` that puts an edge or the centre of the rect on one of `lines`. */
function toLine(
  start: number,
  size: number,
  lines: readonly number[],
  threshold: number
): number | null {
  let offset: number | null = null;
  let closest = threshold;
  for (const edge of [start, start + size / 2, start + size]) {
    for (const line of lines) {
      const distance = Math.abs(line - edge);
      if (distance <= closest) {
        closest = distance;
        offset = line - edge;
      }
    }
  }
  return offset;
}

/**
 * Snaps the rect's edges or centre to the guide lines within `threshold`. Returns only the axes that
 * snapped, and the lines they snapped to so they can be highlighted.
 */
export function snapToGuides(
  rect: PdfRect,
  guides: RulerGuides,
  threshold: number
): { x?: number; y?: number; hit: { x: number | null; y: number | null } } {
  const dx = toLine(rect.x, rect.width, guides.x, threshold);
  const dy = toLine(rect.y, rect.height, guides.y, threshold);
  const at = (
    start: number,
    size: number,
    offset: number,
    lines: readonly number[]
  ): number | null => {
    const edges = [start + offset, start + offset + size / 2, start + offset + size];
    return lines.find(line => edges.some(edge => Math.abs(edge - line) < 0.01)) ?? null;
  };
  return {
    ...(dx === null ? {} : { x: rect.x + dx }),
    ...(dy === null ? {} : { y: rect.y + dy }),
    hit: {
      x: dx === null ? null : at(rect.x, rect.width, dx, guides.x),
      y: dy === null ? null : at(rect.y, rect.height, dy, guides.y),
    },
  };
}

/** The bounding box of several rects; null for none. */
export function boundsOf(rects: readonly PdfRect[]): PdfRect | null {
  if (!rects.length) return null;
  const left = Math.min(...rects.map(r => r.x));
  const top = Math.min(...rects.map(r => r.y));
  const right = Math.max(...rects.map(r => r.x + r.width));
  const bottom = Math.max(...rects.map(r => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** A guide added at `at` on `axis`, kept sorted, a line already within half a point left as is. */
export function addGuide(guides: RulerGuides, axis: GuideAxis, at: number): RulerGuides {
  if (guides[axis].some(line => Math.abs(line - at) < 0.5)) return guides;
  return { ...guides, [axis]: [...guides[axis], at].sort((a, b) => a - b) };
}

export function removeGuide(guides: RulerGuides, axis: GuideAxis, index: number): RulerGuides {
  return { ...guides, [axis]: guides[axis].filter((_, i) => i !== index) };
}

export function moveGuide(
  guides: RulerGuides,
  axis: GuideAxis,
  index: number,
  at: number
): RulerGuides {
  return { ...guides, [axis]: guides[axis].map((line, i) => (i === index ? at : line)) };
}

/** Whether a position along a page `length` points long is on the page, so a guide dropped there stays. */
export function onPage(at: number, length: number): boolean {
  return at >= 0 && at <= length;
}

const PREFS_KEY = 'dc.pdfEditor.layout';

/** Reads the saved choices; anything missing, broken or blocked falls back to the defaults. */
export function readLayoutPrefs(
  storage: Pick<Storage, 'getItem'> | null = safeStorage()
): LayoutPrefs {
  try {
    const saved = JSON.parse(storage?.getItem(PREFS_KEY) ?? 'null') as Partial<StoredLayoutPrefs> | null;
    if (!saved || typeof saved !== 'object') return DEFAULT_LAYOUT_PREFS;
    return {
      rulers: typeof saved.rulers === 'boolean' ? saved.rulers : DEFAULT_LAYOUT_PREFS.rulers,
      grid: typeof saved.grid === 'boolean' ? saved.grid : DEFAULT_LAYOUT_PREFS.grid,
      gridStepMm: GRID_STEPS_MM.includes(saved.gridStepMm as GridStepMm)
        ? (saved.gridStepMm as GridStepMm)
        : DEFAULT_LAYOUT_PREFS.gridStepMm,
      snapToGrid:
        typeof saved.snapToGrid === 'boolean' ? saved.snapToGrid : DEFAULT_LAYOUT_PREFS.snapToGrid,
      resizeHandles: saved.handleStyle === 'corner' ? 'corner' : 'circles',
      background: CANVAS_BACKGROUNDS.includes(saved.canvas as CanvasBackground)
        ? (saved.canvas as CanvasBackground)
        : DEFAULT_LAYOUT_PREFS.background,
      fieldRadius: FIELD_RADII.includes(saved.fieldRadius as number)
        ? (saved.fieldRadius as number)
        : 3,
    };
  } catch {
    return DEFAULT_LAYOUT_PREFS;
  }
}

export function writeLayoutPrefs(
  prefs: LayoutPrefs,
  storage: Pick<Storage, 'setItem'> | null = safeStorage()
): void {
  try {
    const { resizeHandles, background, ...rest } = prefs;
    const stored: StoredLayoutPrefs = { ...rest, handleStyle: resizeHandles, canvas: background };
    storage?.setItem(PREFS_KEY, JSON.stringify(stored));
  } catch {
    // Private windows and blocked storage simply do not remember.
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
/** How fields are resized: the classic corner grip (keeps proportions) or round handles on every side. */

/**
 * The rect after dragging a side or corner handle by (dx, dy) points: the opposite side stays put,
 * the size never goes under the minimum, and the rect stays on the page. Holding the proportions
 * (`keepRatio`, Shift) scales a corner drag evenly.
 */
export function resizeRect(
  start: { x: number; y: number; width: number; height: number },
  dir: ResizeDir,
  dx: number,
  dy: number,
  min: { width: number; height: number },
  page: { width: number; height: number } | null,
  keepRatio = false
): { x: number; y: number; width: number; height: number } {
  const right = start.x + start.width;
  const bottom = start.y + start.height;
  let left = start.x;
  let top = start.y;
  let r = right;
  let b = bottom;
  if (dir.includes('w')) left = Math.min(start.x + dx, right - min.width);
  if (dir.includes('e')) r = Math.max(right + dx, start.x + min.width);
  if (dir.includes('n')) top = Math.min(start.y + dy, bottom - min.height);
  if (dir.includes('s')) b = Math.max(bottom + dy, start.y + min.height);
  if (page) {
    left = Math.max(0, left);
    top = Math.max(0, top);
    r = Math.min(page.width, r);
    b = Math.min(page.height, b);
  }
  let width = r - left;
  let height = b - top;
  if (keepRatio && dir.length === 2) {
    const scale = Math.max(width / start.width, height / start.height);
    width = Math.max(min.width, start.width * scale);
    height = Math.max(min.height, start.height * scale);
    if (page) {
      const fit = Math.min(
        1,
        (dir.includes('w') ? right : page.width - start.x) / width,
        (dir.includes('n') ? bottom : page.height - start.y) / height
      );
      width *= fit;
      height *= fit;
    }
    if (dir.includes('w')) left = right - width;
    if (dir.includes('n')) top = bottom - height;
  }
  return { x: left, y: top, width, height };
}
