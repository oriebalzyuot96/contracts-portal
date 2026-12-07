import { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { PdfSignerFieldState } from '../../enums/dom-field-layer-pdf-signer-field-state.enum';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';

/** Signature and initials are always required of the signer, whatever the stored flag says. */
const ALWAYS_REQUIRED_TYPES: readonly string[] = [FieldType.Signature, FieldType.Image];

export function signerFieldFilled(field: FieldInterfaceNew): boolean {
  const value = field.value;
  return (
    String(field.defaultValue ?? '').trim() !== '' ||
    value === true ||
    (value != null && value !== false && String(value).trim() !== '')
  );
}

/** The signer's own fields are marked `isApproval`; every other field belongs to another party. */
export function signerFieldState(field: FieldInterfaceNew): PdfSignerFieldState {
  if (String(field.isApproval) !== 'true') return PdfSignerFieldState.Others;
  if (signerFieldFilled(field)) return PdfSignerFieldState.Done;
  const required = field.required || ALWAYS_REQUIRED_TYPES.includes(String(field.type ?? ''));
  return required ? PdfSignerFieldState.Required : PdfSignerFieldState.Optional;
}
