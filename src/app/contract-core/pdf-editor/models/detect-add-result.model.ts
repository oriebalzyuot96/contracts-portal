import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';

/** What the screen did with a batch of detected fields. */
export interface DetectAddResult {
  readonly added: number;
  /** Types its rules refused anywhere in the document (the company stamp, ...); all their suggestions go. */
  readonly refusedTypes: readonly FieldType[];
  /** Types refused on one page only (a second signature there); suggestions on other pages stay. */
  readonly refusedOnPage?: readonly { readonly type: FieldType; readonly page: number }[];
}
