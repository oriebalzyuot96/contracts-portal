import type { WritableSignal } from '@angular/core';
import type { PageTextLine } from './text-edit-page-text-line.model';

/** What starting to edit a line needs from the text service. */
export interface EditStartText {
  start(): void;
  pageLines(page: number): Promise<PageTextLine[]>;
  openLine(page: number, line: PageTextLine): { id: string };
  readonly caretPoint: WritableSignal<{ boxId: string; x: number; y: number } | null>;
}
