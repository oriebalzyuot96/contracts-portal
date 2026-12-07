import { Injectable, Signal, signal } from '@angular/core';

export interface PdfReadingTools {
  readonly readAloudOffered: boolean;
  readonly readAloudActive: Signal<boolean>;
  readonly readerViewOffered: boolean;
  toggleReadAloud(): void;
  openReaderView(): void;
  zoom(step: 1 | -1): void;
}

/**
 * Provided by a screen that shows the page look menu outside the PDF toolbar. The editor hands it
 * its reading tools, and the toolbar leaves out its own page look button and menu.
 */
@Injectable()
export class PdfReadingToolsHost {
  readonly tools = signal<PdfReadingTools | null>(null);
}
