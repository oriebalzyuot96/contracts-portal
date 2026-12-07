import { TourBox, TourFrame, TourStep, TourStop } from './tour.types';

const EDGE = 12;
const GAP = 12;
const SPOT_PAD = 6;
const CARD_WIDTH = 340;
/** Room the card needs above or below its target before it is placed there. */
const CARD_ROOM = 220;

export interface TourViewport {
  readonly width: number;
  readonly height: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)));
}

/** Smallest side, in pixels, a target needs to be pointed at: a closed panel is still laid out, a few pixels wide. */
const MIN_TARGET = 8;

/** Whether an element takes real room on screen: a panel closed to nothing, or an empty bar, does not. */
function takesRoom(element: Element): boolean {
  if (!element.getClientRects().length) return false;
  const box = element.getBoundingClientRect();
  return box.width >= MIN_TARGET && box.height >= MIN_TARGET;
}

/** The steps whose target is on screen, each with its element. */
export function tourStops(root: ParentNode, steps: readonly TourStep[]): TourStop[] {
  const found: TourStop[] = [];
  for (const step of steps) {
    const element = Array.from(root.querySelectorAll(step.target)).find(takesRoom);
    if (element) found.push({ step, element });
  }
  return found;
}

/**
 * Where the highlight and the card go for a target: the card below it, else above, else beside
 * it, else over its lower part. Positions are viewport pixels for fixed elements.
 */
export function tourFrame(target: TourBox, view: TourViewport): TourFrame {
  const top = clamp(target.top - SPOT_PAD, 0, view.height);
  const left = clamp(target.left - SPOT_PAD, 0, view.width);
  const spot: TourBox = {
    top,
    left,
    width: Math.min(target.left + target.width + SPOT_PAD, view.width) - left,
    height: Math.min(target.top + target.height + SPOT_PAD, view.height) - top,
  };
  const width = Math.min(CARD_WIDTH, view.width - EDGE * 2);
  const centred = clamp(spot.left + spot.width / 2 - width / 2, EDGE, view.width - width - EDGE);
  const below = view.height - (spot.top + spot.height);
  const size = `width:${width}px`;
  if (below >= CARD_ROOM)
    return { spot, card: `${size};left:${centred}px;top:${spot.top + spot.height + GAP}px` };
  if (spot.top >= CARD_ROOM)
    return { spot, card: `${size};left:${centred}px;bottom:${view.height - spot.top + GAP}px` };
  const middle = clamp(spot.top + EDGE, EDGE, view.height - CARD_ROOM - EDGE);
  if (spot.left >= width + GAP + EDGE)
    return { spot, card: `${size};left:${spot.left - width - GAP}px;top:${middle}px` };
  if (view.width - (spot.left + spot.width) >= width + GAP + EDGE)
    return { spot, card: `${size};left:${spot.left + spot.width + GAP}px;top:${middle}px` };
  return { spot, card: `${size};left:${centred}px;bottom:${EDGE * 2}px` };
}
