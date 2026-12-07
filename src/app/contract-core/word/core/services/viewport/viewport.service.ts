import { DestroyRef, inject, Injectable, signal } from '@angular/core';

/** The app's phone breakpoint: below it panels, menus and dialogs open as bottom sheets. */
const PHONE_QUERY = '(max-width: 900px)';

/** Phones and tablets: narrow windows, and touch screens up to a large tablet in landscape. */
const HANDHELD_QUERY = '(max-width: 1024px), (pointer: coarse) and (max-width: 1366px)';

/**
 * The app-wide phone breakpoint (the same as the stylesheets' `max-width: 767.98px`): the contract
 * editor folds its toolbar into one row and opens its menus and panels as titled sheets below it.
 */
const COMPACT_QUERY = '(max-width: 767.98px)';

/** Whether the window is phone sized, or a phone or tablet, kept in step with the media queries. */
@Injectable()
export class ViewportService {
  readonly phone = signal(false);
  readonly handheld = signal(false);
  readonly compact = signal(false);

  constructor() {
    const phone = matchMedia(PHONE_QUERY);
    const handheld = matchMedia(HANDHELD_QUERY);
    const compact = matchMedia(COMPACT_QUERY);
    const sync = () => {
      this.phone.set(phone.matches);
      this.handheld.set(handheld.matches);
      this.compact.set(compact.matches);
    };
    sync();
    phone.addEventListener('change', sync);
    handheld.addEventListener('change', sync);
    compact.addEventListener('change', sync);
    inject(DestroyRef).onDestroy(() => {
      phone.removeEventListener('change', sync);
      handheld.removeEventListener('change', sync);
      compact.removeEventListener('change', sync);
    });
  }
}
