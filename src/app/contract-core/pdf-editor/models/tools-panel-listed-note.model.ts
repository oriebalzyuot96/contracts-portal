import type { TextBox } from './text-edit-text-box.model';
import { type SavedNote } from './saved-notes-saved-note.model';

export interface ListedNote {
  readonly key: string;
  readonly page: number;
  readonly text: string;
  readonly resolved: boolean;
  readonly box?: TextBox;
  readonly saved?: SavedNote;
}
