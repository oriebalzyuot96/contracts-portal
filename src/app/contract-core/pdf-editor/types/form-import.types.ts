import type { FieldType as AcroFieldType } from '@contract-core/pdf-library/enums/interactive-field-type.enum';
import type { DetectAddResult } from '../models/detect-add-result.model';
import type { DetectedField } from '../models/detected-field.model';
import type { PdfRect } from '../models/geometry-pdf-rect.model';
import type { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import type { FormImportSkipReason } from '../enums/form-import-skip-reason.enum';
import type { FormImportFileError } from '../enums/form-import-file-error.enum';
import type { PdfSize } from '../models/geometry-pdf-size.model';

/** The screen's answer for a kind of field on a page: why it would refuse it, or null. */
export type FormImportRefusal = (type: FieldType, page: number) => FormImportSkipReason | null;

/** One widget of a form field the file already has, on the page as shown. */
export interface AcroWidget {
  /** 0-based. */
  readonly page: number;
  readonly kind: AcroFieldType;
  /** The field's full name in the file. */
  readonly name: string;
  /** The field's tooltip (/TU), or its own short name. */
  readonly label: string;
  /** PDF points at scale 1, top-left origin, after the page's rotation. */
  readonly rect: PdfRect;
  /** A text field that holds a date (by its name, label or date format). */
  readonly dateLike: boolean;
}

/** What reading the open file's form found. */
export interface FormFieldScan {
  /** Identifies the document, so the question is asked once for it. */
  readonly key: string;
  readonly widgets: readonly AcroWidget[];
  /** A signature field in the file is signed; the file's form is then left as it is. */
  readonly signed: boolean;
  /** Each page's size as shown (crop box and rotation applied), in PDF points. */
  readonly pageSizes: readonly PdfSize[];
}

/** Reading another PDF for its form fields: what it has, or why it could not be read. */
export interface FormFileRead {
  readonly scan: FormFieldScan | null;
  readonly error: FormImportFileError | null;
}

/** A field already placed in the editor, on its page. */
export interface PlacedFieldRect extends PdfRect {
  readonly page: number;
}

/** What the editor gives the import: the screen's own add flow and the fields already there. */
export interface FormImportPort {
  /** The screen adds fields here (it has an add flow and the document can be edited). */
  enabled(): boolean;
  /** A cheap check of the shown document before its bytes are read: it declares a form. */
  mayHaveForm(): Promise<boolean>;
  /** Adds fields through the screen, for the selected recipient and under its field rules. */
  create(found: readonly DetectedField[]): void | DetectAddResult | Promise<void | DetectAddResult>;
  placed(): readonly PlacedFieldRect[];
  /** Why the screen would refuse a kind of field on a page, read before anything is added. */
  refusal?: FormImportRefusal;
}

/** How the import went. */
export interface FormImportOutcome {
  readonly added: number;
  /** Fields the screen's rules refused (a second signature on a page, a type it does not offer). */
  readonly refused: number;
  /** The refused fields by their label and the kind they would have become, in reading order. */
  readonly refusedFields: readonly RefusedField[];
  /** The file's own form fields were taken out of it. */
  readonly removed: boolean;
}

/** A form field of the file that the screen's rules did not let in. */
export interface RefusedField {
  readonly label: string;
  readonly type: FieldType;
}
