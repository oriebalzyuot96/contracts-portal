import { WritableSignal } from '@angular/core';

/**
 * Runs an async action unless the same action is already running, and keeps `busy` true while it
 * runs. Buttons bind `busy` to stay disabled, so a double click never fires the action twice.
 */
export async function runWithBusySignal(busy: WritableSignal<boolean>, action: () => Promise<void>): Promise<void> {
  if (busy()) return;
  busy.set(true);
  try {
    await action();
  } finally {
    busy.set(false);
  }
}

/** Per-row variant: one id at a time is busy. */
export async function runWithBusyId<T>(busy: WritableSignal<T | null>, id: T, action: () => Promise<void>): Promise<void> {
  if (busy() !== null) return;
  busy.set(id);
  try {
    await action();
  } finally {
    busy.set(null);
  }
}
