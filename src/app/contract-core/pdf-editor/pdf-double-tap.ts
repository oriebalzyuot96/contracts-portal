import type { Tap } from './models/double-tap-tap.model';
import { DOUBLE_TAP_MS, DOUBLE_TAP_DISTANCE, DOUBLE_TAP_ZOOM } from './constants/double-tap.constants';
export function isDoubleTap(previous: Tap | null, next: Tap): boolean {
  return (
    previous !== null &&
    next.time - previous.time <= DOUBLE_TAP_MS &&
    Math.hypot(next.x - previous.x, next.y - previous.y) <= DOUBLE_TAP_DISTANCE
  );
}

/** A double tap zooms in when the page fits, and back out to the fitted width when already zoomed. */
export function doubleTapTarget(currentPercent: number, fitPercent: number): number | 'fit' {
  return currentPercent > fitPercent * 1.3 ? 'fit' : Math.max(DOUBLE_TAP_ZOOM, fitPercent * 2);
}
