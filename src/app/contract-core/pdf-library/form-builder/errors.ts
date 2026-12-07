import type { FormBuilderErrorCode } from '../enums/form-builder-error-code.enum';

/** The field specs cannot be built: a limit was crossed or a spec is invalid. Nothing was changed. */
export class FormBuilderError extends Error {
  constructor(
    readonly code: FormBuilderErrorCode,
    message: string,
    /** The id of the offending spec, when there is one. */
    readonly fieldId?: string
  ) {
    super(fieldId === undefined ? message : `Field "${fieldId}": ${message}`);
    this.name = 'FormBuilderError';
  }
}
