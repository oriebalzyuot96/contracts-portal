import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { scheduleEvery } from '../../utils/schedule.util';

/** How often relative times ("5 minutes ago") are refreshed. */
const TICK_MS = 30_000;

/** The current time as a signal, so relative times in the comments stay fresh. */
@Injectable()
export class ClockService {
  readonly now = signal(Date.now());

  constructor() {
    inject(DestroyRef).onDestroy(scheduleEvery(() => this.now.set(Date.now()), TICK_MS));
  }
}
