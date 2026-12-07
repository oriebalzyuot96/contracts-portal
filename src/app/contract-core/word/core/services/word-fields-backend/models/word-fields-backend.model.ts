import type { SignatureField, Signer } from '../../../../engine/fields';

/** What the server will receive: every field with the recipient it belongs to. */
export interface WordFieldsPayload {
  fields: SignatureField[];
  recipients: Signer[];
}
