import { DocField } from '../../../../engine/doc-fields';

/** A field of the Insert Field list with its label. */
export interface FieldChoice {
  kind: DocField;
  label: string;
}
