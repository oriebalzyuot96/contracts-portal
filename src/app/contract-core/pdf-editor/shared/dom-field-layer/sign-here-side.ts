/** Where a "Sign here" tag sits around its field, in page terms (pages are always laid out left to right). */
export type SignHereSide = 'left' | 'right' | 'top' | 'bottom';

export interface SignHereRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The tag's size at zoom 1, in PDF points: wide enough for "Sign here" or its Arabic, and the arrow. */
export const SIGN_HERE_TAG = { width: 96, height: 20 } as const;
const GAP = 4;

const overlaps = (a: SignHereRect, b: SignHereRect): boolean =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

const overlapArea = (a: SignHereRect, b: SignHereRect): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

function tagRect(field: SignHereRect, side: SignHereSide, scale: number): SignHereRect {
  const width = SIGN_HERE_TAG.width * scale;
  const height = SIGN_HERE_TAG.height * scale;
  const middleY = field.y + field.height / 2 - height / 2;
  const middleX = field.x + field.width / 2 - width / 2;
  switch (side) {
    case 'left':
      return { x: field.x - GAP - width, y: middleY, width, height };
    case 'right':
      return { x: field.x + field.width + GAP, y: middleY, width, height };
    case 'top':
      return { x: middleX, y: field.y - GAP - height, width, height };
    case 'bottom':
      return { x: middleX, y: field.y + field.height + GAP, width, height };
  }
}

/**
 * The side of the field where the tag fits: on the page and clear of every other field. The side
 * the reader starts from comes first (left, or right in Arabic), then the other side, then above
 * and below. When no side is clear, the one that covers the least of the other fields wins.
 */
export function signHereSide(
  field: SignHereRect,
  others: readonly SignHereRect[],
  page: { width: number; height: number },
  rtl: boolean,
  /** How much larger than at zoom 1 the tag is drawn, in page units (it keeps a readable size). */
  scale = 1
): SignHereSide {
  const order: SignHereSide[] = rtl
    ? ['right', 'left', 'top', 'bottom']
    : ['left', 'right', 'top', 'bottom'];
  let best: SignHereSide = order[0];
  let bestCost = Number.POSITIVE_INFINITY;
  for (const side of order) {
    const rect = tagRect(field, side, scale);
    const outside =
      Math.max(0, -rect.x) +
      Math.max(0, rect.x + rect.width - page.width) +
      Math.max(0, -rect.y) +
      Math.max(0, rect.y + rect.height - page.height);
    const covered = others.reduce(
      (sum, other) => sum + (overlaps(rect, other) ? overlapArea(rect, other) : 0),
      0
    );
    if (!outside && !covered) return side;
    const cost = outside * 1000 + covered;
    if (cost < bestCost) {
      best = side;
      bestCost = cost;
    }
  }
  return best;
}
