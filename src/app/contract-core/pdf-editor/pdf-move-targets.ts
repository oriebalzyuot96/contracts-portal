import type { PdfMenuRecipient } from './models/menu-pdf-menu-recipient.model';

/** Fields only a signer can own: the sender cannot sign, initial or scan a code for the document. */
const SIGNER_ONLY_TYPES: ReadonlySet<string> = new Set(['Signature', 'Initials', 'QrCode']);

/** Whether the sender can fill in a field of this type ("Prefilled by you"). */
export function fieldCanBePrefilled(type: unknown): boolean {
  return !SIGNER_ONLY_TYPES.has(String(type));
}

/**
 * The recipients a field of `type` owned by `owner` can go to: every movable one but its own, and
 * "Prefilled by you" for the types the sender can fill in. A field the sender owns can go to any
 * movable recipient.
 */
export function moveTargetsFor(
  recipients: readonly PdfMenuRecipient[],
  owner: PdfMenuRecipient,
  type: unknown
): PdfMenuRecipient[] {
  const takes = (r: PdfMenuRecipient): boolean =>
    r.movable !== false || (!!r.prefilled && fieldCanBePrefilled(type));
  return takes(owner) || owner.prefilled
    ? recipients.filter(r => r.key !== owner.key && takes(r))
    : [];
}
