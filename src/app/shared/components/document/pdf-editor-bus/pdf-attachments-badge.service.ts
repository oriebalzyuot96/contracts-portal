import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Lets a screen that shows attachments under the document offer a count badge in the viewer's
 * toolbar. The screen publishes the count (null for none) and scrolls to them when asked.
 */
@Injectable({ providedIn: 'root' })
export class PdfAttachmentsBadgeService {
  readonly count = signal<number | null>(null);
  /** Pages of the main file when the attachments are shown after it in one scroll, else null. */
  readonly mainPageCount = signal<number | null>(null);
  /**
   * In that one scroll, where each file starts (0-based page) and how many pages it has: the main
   * file first, then each attachment. The pager counts within the file on screen. Null otherwise.
   */
  readonly fileRanges = signal<readonly { start: number; count: number }[] | null>(null);
  readonly jumpRequested = new Subject<void>();

  jump(): void {
    this.jumpRequested.next();
  }
}
