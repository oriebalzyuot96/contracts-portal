import { PresentationCommand } from '../../enums/presentation-command.enum';
import type { PresentationKey, PresentationTouch } from '../../types/presentation.types';
import { SWIPE_MIN_PX, TAP_SLOP_PX } from '../../constants/presentation.constants';

const SWIPE_RATIO = 1.5;
const SWIPE_MAX_MS = 700;

const TAP_MAX_MS = 350;

/**
 * The command for a key press. The arrows follow the reading direction: in Arabic the next page is
 * to the left, as in a printed Arabic book.
 */
export function commandForKey(event: PresentationKey, rtl: boolean): PresentationCommand | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
  const back = rtl ? 'ArrowRight' : 'ArrowLeft';
  switch (event.key) {
    case forward:
    case 'ArrowDown':
    case 'PageDown':
    case 'Enter':
    case 'n':
    case 'N':
      return PresentationCommand.Next;
    case ' ':
      return event.shiftKey ? PresentationCommand.Previous : PresentationCommand.Next;
    case back:
    case 'ArrowUp':
    case 'PageUp':
    case 'Backspace':
    case 'p':
    case 'P':
      return PresentationCommand.Previous;
    case 'Home':
      return PresentationCommand.First;
    case 'End':
      return PresentationCommand.Last;
    case 'f':
    case 'F':
      return PresentationCommand.ToggleFit;
    case 'Escape':
      return PresentationCommand.Exit;
    default:
      return null;
  }
}

/** The page change for a swipe, or null when the touch was not a sideways swipe. */
export function commandForSwipe(touch: PresentationTouch, rtl: boolean): PresentationCommand | null {
  const sideways = Math.abs(touch.dx);
  if (touch.ms > SWIPE_MAX_MS || sideways < SWIPE_MIN_PX) return null;
  if (sideways < Math.abs(touch.dy) * SWIPE_RATIO) return null;
  const towardsStart = touch.dx > 0;
  return towardsStart !== rtl ? PresentationCommand.Previous : PresentationCommand.Next;
}

/** Whether the touch was a tap rather than a scroll or a swipe. */
export function isTap(touch: PresentationTouch): boolean {
  return touch.ms <= TAP_MAX_MS && Math.hypot(touch.dx, touch.dy) < TAP_SLOP_PX;
}

/** The page a navigation command leads to, kept within the document; null for other commands. */
export function pageAfter(command: PresentationCommand, page: number, pages: number): number | null {
  if (pages < 1) return null;
  const last = pages - 1;
  switch (command) {
    case PresentationCommand.Next:
      return Math.min(last, page + 1);
    case PresentationCommand.Previous:
      return Math.max(0, page - 1);
    case PresentationCommand.First:
      return 0;
    case PresentationCommand.Last:
      return last;
    default:
      return null;
  }
}

/** How far through the document the page is, from 0 to 100. */
export function progressOf(page: number, pages: number): number {
  return pages > 1 ? Math.round((page / (pages - 1)) * 1000) / 10 : 100;
}
