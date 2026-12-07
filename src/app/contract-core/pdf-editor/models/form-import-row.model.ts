import type { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import type { FormImportSkipReason } from '../enums/form-import-skip-reason.enum';

/** One form field of the file as the import dialog lists it. */
export interface FormImportRow {
  /** The field's place in the scanned widgets. */
  readonly id: number;
  /** The field's name in the file. */
  readonly name: string;
  /** The editor field it becomes; null for one that is never added. */
  readonly type: FieldType | null;
  /** 0-based. */
  readonly page: number;
  /** Why it cannot be added; null when it can. */
  readonly skip: FormImportSkipReason | null;
}
