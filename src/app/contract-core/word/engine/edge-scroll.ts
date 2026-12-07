import { Cancel, scheduleFrame } from '../core/utils/schedule.util';

const EDGE = 48;

/**
 * Scrolls `box` (or its nearest scrolling parent) while a drag's pointer rests near its top or
 * bottom edge, calling `again` with the last pointer event after every step so the drag follows
 * the content under the still pointer.
 */
export function edgeScroll(from: HTMLElement, again: (ev: PointerEvent) => void) {
  let box: HTMLElement | null = from;
  while (
    box &&
    !(box.scrollHeight > box.clientHeight && /(auto|scroll)/.test(getComputedStyle(box).overflowY))
  )
    box = box.parentElement;
  let last: PointerEvent | null = null;
  let frame: Cancel | null = null;
  const speed = () => {
    if (!box || !last) return 0;
    const r = box.getBoundingClientRect();
    if (last.clientY < r.top + EDGE) return -Math.ceil((r.top + EDGE - last.clientY) / 4);
    if (last.clientY > r.bottom - EDGE) return Math.ceil((last.clientY - r.bottom + EDGE) / 4);
    return 0;
  };
  const tick = () => {
    frame = null;
    const v = speed();
    if (!v || !box || !last) return;
    const before = box.scrollTop;
    box.scrollTop += v;
    if (box.scrollTop === before) return;
    again(last);
    frame = scheduleFrame(tick);
  };
  return {
    at(ev: PointerEvent) {
      last = ev;
      if (!frame && speed()) frame = scheduleFrame(tick);
    },
    stop() {
      frame?.();
      frame = null;
      last = null;
    },
  };
}
