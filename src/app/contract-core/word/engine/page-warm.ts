import { Cancel, scheduleAfter } from '../core/utils/schedule.util';

/** Marks a page holder whose layout is kept, so scrolling it into view costs no layout. */
export const WARM_ATTRIBUTE = 'warm';

/** Pause after a render before pages are laid out ahead, so typing is never behind a page layout. */
export const WARM_START_MS = 600;

/** Pause between two pages laid out ahead. */
export const WARM_STEP_MS = 40;

/** Page indexes nearest first around `centre`, among `count` pages. */
export function warmOrder(count: number, centre: number): number[] {
  const order: number[] = [];
  const at = Math.min(Math.max(centre, 0), count - 1);
  for (let d = 0; order.length < count; d++) {
    if (at - d >= 0) order.push(at - d);
    if (d && at + d < count) order.push(at + d);
    if (at - d < 0 && at + d >= count) break;
  }
  return order;
}

/**
 * Pages away from the viewport skip layout (content-visibility), so each one is laid out when
 * scrolled into view, which makes a scroll through a heavy page stutter. A short document draws
 * all of its pages anyway: this lays them out ahead in the background, one task per page, nearest
 * the viewport first, and keeps them laid out.
 */
export class PageWarmer {
  private stop: Cancel = () => undefined;

  /** Starts over: pages already warm stay warm, the others are warmed once the view is quiet. */
  restart(holders: readonly HTMLElement[], centre: () => number): void {
    this.stop();
    if (holders.every(h => h.dataset[WARM_ATTRIBUTE])) return;
    this.stop = scheduleAfter(() => {
      const cold = warmOrder(holders.length, centre()).filter(i => !holders[i].dataset[WARM_ATTRIBUTE]);
      let next = 0;
      const step = () => {
        const holder = holders[cold[next++]];
        if (holder?.isConnected) holder.dataset[WARM_ATTRIBUTE] = '1';
        if (next < cold.length) this.stop = scheduleAfter(step, WARM_STEP_MS);
      };
      step();
    }, WARM_START_MS);
  }

  cancel(): void {
    this.stop();
  }
}
