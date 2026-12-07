import type { PageTextLine } from './text-edit-page-text-line.model';

/** Somewhere text can be replaced: a box being edited, or a line of the page not opened yet. */
export interface Place {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly text: string;
  readonly boxId: string | null;
  readonly line: PageTextLine | null;
}
