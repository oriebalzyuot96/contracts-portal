import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

export type PdfSidePanel = 'start' | 'end';

export interface PdfSidePanelsState {
  /** Left out when the screen has no start panel. */
  start?: boolean;
  end: boolean;
  /** Translation key naming the end panel; the signer's decision panel when left out. */
  endLabel?: string;
  /** The end panel cannot be closed right now (it holds a step the signer must finish). */
  endLocked: boolean;
}

/**
 * Lets a screen that frames the PDF viewer with side panels offer their toggles in the viewer's
 * toolbar. The screen publishes the state and handles the requests; null means it has no panels.
 */
@Injectable({ providedIn: 'root' })
export class PdfSidePanelsService {
  readonly state = signal<PdfSidePanelsState | null>(null);
  readonly toggleRequested = new Subject<PdfSidePanel>();

  toggle(panel: PdfSidePanel): void {
    this.toggleRequested.next(panel);
  }
}
