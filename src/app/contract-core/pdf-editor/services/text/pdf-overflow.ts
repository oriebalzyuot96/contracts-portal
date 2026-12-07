import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import type { TextBox } from '../../models/text-edit-text-box.model';
import type { TextStyle } from '../../models/text-edit-text-style.model';
import { PAGE_MARGIN, MIN_FIT_SIZE } from '../../constants/text.constants';
import { OverflowCause } from '../../enums/text-overflow-cause.enum';
import type { OverflowCheck } from '../../models/text-overflow-check.model';
import type { OverflowPlan } from '../../models/text-overflow-plan.model';
import type { OverflowObstacle } from '../../types/text-overflow-obstacle.types';

const SIZE_STEP = 0.5;
/** Height a box may exceed its room by before it counts as overflowing, in points. */
const TOLERANCE = 0.5;
/** Space left between a box pushed down and the one above it, in points. */
const PUSH_GAP = 4;

const SOLID_KINDS: ReadonlySet<string> = new Set(['text', 'table', 'image', 'chart']);

function isSolid(box: OverflowObstacle): boolean {
  return !box.kind || SOLID_KINDS.has(box.kind);
}

function shareColumn(a: PdfRect, b: PdfRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width;
}

function blockersOf(box: TextBox, others: readonly OverflowObstacle[]): OverflowObstacle[] {
  return others
    .filter(
      other =>
        other.id !== box.id &&
        other.page === box.page &&
        isSolid(other) &&
        other.rect.y >= box.rect.y &&
        shareColumn(box.rect, other.rect)
    )
    .sort((a, b) => a.rect.y - b.rect.y);
}

/**
 * Whether `contentHeight` points of text, starting at the box's top, stay on the page and clear
 * of the boxes below on the same page. The box's own rect height is not the limit: text that has
 * outgrown it is exactly what is checked.
 */
export function checkOverflow(
  box: TextBox,
  others: readonly OverflowObstacle[],
  pageHeight: number,
  contentHeight: number = box.rect.height
): OverflowCheck {
  const pageLimit = pageHeight - PAGE_MARGIN;
  const below = blockersOf(box, others).filter(other => other.rect.y > box.rect.y);
  const next = below[0];
  const limit = next ? Math.min(pageLimit, next.rect.y) : pageLimit;
  const bottom = box.rect.y + contentHeight;
  const excess = Math.max(0, bottom - limit);
  if (excess <= TOLERANCE)
    return { overflows: false, cause: null, limit, excess: 0, blockers: [] };
  const reached = below.filter(other => other.rect.y < bottom).map(other => other.id);
  return {
    overflows: true,
    cause: next && next.rect.y <= pageLimit ? OverflowCause.Neighbour : OverflowCause.Page,
    limit,
    excess,
    blockers: reached,
  };
}
/** The box made as tall as its text; it fits when that stays within the room. */
export function growPlan(
  box: TextBox,
  others: readonly OverflowObstacle[],
  pageHeight: number,
  contentHeight: number
): OverflowPlan {
  const check = checkOverflow(box, others, pageHeight, contentHeight);
  return {
    fits: !check.overflows,
    rect: { ...box.rect, height: contentHeight },
    size: box.style.size,
    moves: new Map(),
  };
}

/**
 * The largest size (in half points, down to `MIN_FIT_SIZE`) at which the text fits the room.
 * Text height is taken as proportional to the size, which never underestimates it: smaller text
 * also wraps onto fewer lines.
 */
export function shrinkPlan(
  box: TextBox,
  others: readonly OverflowObstacle[],
  pageHeight: number,
  contentHeight: number
): OverflowPlan {
  const current = box.style.size;
  const room = checkOverflow(box, others, pageHeight, 0).limit - box.rect.y;
  const scaled = (size: number): number => (contentHeight * size) / current;
  let size = current;
  while (size > MIN_FIT_SIZE && scaled(size) > room + TOLERANCE) size -= SIZE_STEP;
  size = Math.max(MIN_FIT_SIZE, Math.min(current, size));
  return {
    fits: scaled(size) <= room + TOLERANCE,
    rect: { ...box.rect, height: scaled(size) },
    size,
    moves: new Map(),
  };
}

/**
 * The boxes below the text moved down by the same amount, keeping their order, so the text has
 * the room it needs. It fits when the lowest of them still ends above the page margin.
 */
export function pushPlan(
  box: TextBox,
  others: readonly OverflowObstacle[],
  pageHeight: number,
  contentHeight: number
): OverflowPlan {
  const rect = { ...box.rect, height: contentHeight };
  const bottom = box.rect.y + contentHeight;
  const below = blockersOf(box, others).filter(other => other.rect.y > box.rect.y);
  const moves = new Map<string, number>();
  let floor = bottom + PUSH_GAP;
  let fits = bottom <= pageHeight - PAGE_MARGIN;
  for (const other of below) {
    const top = Math.max(other.rect.y, floor);
    if (top !== other.rect.y) moves.set(other.id, top);
    floor = top + other.rect.height + PUSH_GAP;
    if (top + other.rect.height > pageHeight - PAGE_MARGIN) fits = false;
  }
  return { fits, rect, size: box.style.size, moves };
}

/** The box after a plan: its rect and size, with the look kept otherwise. */
export function withPlan(box: TextBox, plan: OverflowPlan): Pick<TextBox, 'rect' | 'style'> {
  const style: TextStyle = plan.size === box.style.size ? box.style : { ...box.style, size: plan.size };
  return { rect: plan.rect, style };
}
