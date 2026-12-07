import type { DraftField } from './draft-field.model';

export interface Draft {
  readonly savedAt: number;
  readonly fields: readonly DraftField[];
}
