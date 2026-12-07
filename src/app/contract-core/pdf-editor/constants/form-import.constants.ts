import { FormImportSkipReason } from '../enums/form-import-skip-reason.enum';
import { FormImportFileError } from '../enums/form-import-file-error.enum';

/** The reason shown on a row that cannot be added. */
export const FORM_IMPORT_SKIP_KEY: Record<FormImportSkipReason, string> = {
  [FormImportSkipReason.Button]: 'PDF_EDITOR_FORM_IMPORT_SKIP_BUTTON',
  [FormImportSkipReason.NotOffered]: 'PDF_EDITOR_FORM_IMPORT_SKIP_NOT_OFFERED',
  [FormImportSkipReason.Limit]: 'PDF_EDITOR_FORM_IMPORT_SKIP_LIMIT',
  [FormImportSkipReason.MissingPage]: 'PDF_EDITOR_FORM_IMPORT_SKIP_PAGE',
};

/** The message for another PDF that could not be read. */
export const FORM_IMPORT_FILE_ERROR_KEY: Record<FormImportFileError, string> = {
  [FormImportFileError.Encrypted]: 'PDF_EDITOR_FORM_IMPORT_FILE_LOCKED',
  [FormImportFileError.Invalid]: 'PDF_EDITOR_FORM_IMPORT_FILE_INVALID',
};
