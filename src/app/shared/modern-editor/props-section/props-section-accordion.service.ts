import { Injectable, signal } from '@angular/core';

/**
 * While enabled, the field properties sections open one at a time and start closed, so a field's
 * settings fit the column without scrolling. The sections' remembered open state is left alone.
 */
@Injectable({ providedIn: 'root' })
export class PropsSectionAccordion {
  readonly enabled = signal(false);
  /** Key of the one open section, or null when all are closed. */
  readonly opened = signal<string | null>(null);
}
