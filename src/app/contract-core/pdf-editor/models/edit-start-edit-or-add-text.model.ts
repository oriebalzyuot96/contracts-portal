import type { EditStartText } from './edit-start-text.model';

/** What editing or adding text at a spot needs from the text service. */
export interface EditOrAddText extends EditStartText {
  addAt(page: number, at: { x: number; y: number }): unknown;
}
