/**
 * The one place that touches the browser's timers. Framework-free, so the engine can use it too.
 * Every helper returns a function that cancels what it scheduled.
 */
export type Cancel = () => void;

/** Runs `fn` once after `ms` milliseconds. */
export function scheduleAfter(fn: () => void, ms: number): Cancel {
  const id = globalThis.setTimeout(fn, ms);
  return () => globalThis.clearTimeout(id);
}

/** Runs `fn` every `ms` milliseconds until cancelled. */
export function scheduleEvery(fn: () => void, ms: number): Cancel {
  const id = globalThis.setInterval(fn, ms);
  return () => globalThis.clearInterval(id);
}

/** Runs `fn` every `ms` milliseconds in the root zone, so a tick that only touches the DOM triggers no change detection. */
export function scheduleEveryUnzoned(fn: () => void, ms: number): Cancel {
  const root = (globalThis as { Zone?: { root: { run: <T>(f: () => T) => T } } }).Zone?.root;
  return root ? root.run(() => scheduleEvery(fn, ms)) : scheduleEvery(fn, ms);
}

/** Runs `fn` before the next paint, for measuring DOM the engine (not Angular) just changed. */
export function scheduleFrame(fn: (time: number) => void): Cancel {
  const id = globalThis.requestAnimationFrame(fn);
  return () => globalThis.cancelAnimationFrame(id);
}

/** Runs `fn` when the browser is idle, or after `timeoutMs` at the latest; where idle callbacks are missing, in a new task. */
export function scheduleIdle(fn: () => void, timeoutMs: number): Cancel {
  const idle = globalThis.requestIdleCallback;
  if (typeof idle !== 'function') return scheduleAfter(fn, 0);
  const id = idle(() => fn(), { timeout: timeoutMs });
  return () => globalThis.cancelIdleCallback(id);
}

/** Runs `fn` at the first idle moment after `ms` milliseconds of quiet, waiting at most `timeoutMs` more for it. */
export function scheduleAfterIdle(fn: () => void, ms: number, timeoutMs: number): Cancel {
  let cancel = scheduleAfter(() => {
    cancel = scheduleIdle(fn, timeoutMs);
  }, ms);
  return () => cancel();
}

/** One pending call at a time: scheduling again replaces the previous call. */
export class ScheduleSlot {
  private cancelPending: Cancel | null = null;

  after(fn: () => void, ms: number): void {
    this.cancel();
    this.cancelPending = scheduleAfter(() => {
      this.cancelPending = null;
      fn();
    }, ms);
  }

  frame(fn: () => void): void {
    this.cancel();
    this.cancelPending = scheduleFrame(() => {
      this.cancelPending = null;
      fn();
    });
  }

  cancel(): void {
    this.cancelPending?.();
    this.cancelPending = null;
  }
}

/** Resolves in a new task, so input and painting get through between slices of long work. */
export function nextTask(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise(resolve => scheduleAfter(resolve, 0));
}

/** Most a slice of long work runs before it gives the browser a turn: well inside a 50 ms long task. */
export const SLICE_MS = 30;

/**
 * Splits long work into slices: the work asks `due()` between steps and awaits `next()` when it is.
 * Work that ends within one slice never waits.
 */
export class TaskSlicer {
  private start = performance.now();

  constructor(private readonly budgetMs = SLICE_MS) {}

  due(): boolean {
    return performance.now() - this.start >= this.budgetMs;
  }

  async next(): Promise<void> {
    await nextTask();
    this.start = performance.now();
  }
}
