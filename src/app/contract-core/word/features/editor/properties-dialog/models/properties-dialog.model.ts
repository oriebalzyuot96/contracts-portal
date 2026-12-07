import { DocPropField } from '../../../../core/enums/doc-props-dialog.enum';

/** A text property of the General page with the field it edits. */
export interface PropRow {
  field: DocPropField;
  label: string;
}
