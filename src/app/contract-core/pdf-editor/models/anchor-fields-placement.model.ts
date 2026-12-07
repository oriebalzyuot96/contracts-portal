import { DetectedField } from './detected-field.model';

/** What the dialog hands the editor: fields to add for one recipient (null keeps the current one). */
export interface AnchorFieldsPlacement {
  readonly recipientKey: string | null;
  readonly fields: readonly DetectedField[];
}
