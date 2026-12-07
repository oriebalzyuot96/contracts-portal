import { SignatureChangeKind } from '../enums/signatures-signature-change-kind.enum';
import { SignatureChangeStatus } from '../enums/signatures-signature-change-status.enum';
import { SignatureVerdict } from '../enums/signatures-signature-verdict.enum';

/** Translation keys and icons for what the signatures panel shows. */
export const VERDICT_LABELS: Readonly<Record<SignatureVerdict, string>> = {
  [SignatureVerdict.Valid]: 'PDF_EDITOR_SIG_STATUS_VALID',
  [SignatureVerdict.InvalidDigest]: 'PDF_EDITOR_SIG_STATUS_INVALID_DIGEST',
  [SignatureVerdict.Invalid]: 'PDF_EDITOR_SIG_STATUS_INVALID',
  [SignatureVerdict.WeakAlgorithm]: 'PDF_EDITOR_SIG_STATUS_WEAK',
  [SignatureVerdict.Unverified]: 'PDF_EDITOR_SIG_STATUS_UNVERIFIED',
  [SignatureVerdict.Unsigned]: 'PDF_EDITOR_SIG_STATUS_UNSIGNED',
};

export const VERDICT_ICONS: Readonly<Record<SignatureVerdict, string>> = {
  [SignatureVerdict.Valid]: 'verified',
  [SignatureVerdict.InvalidDigest]: 'gpp_bad',
  [SignatureVerdict.Invalid]: 'gpp_bad',
  [SignatureVerdict.WeakAlgorithm]: 'gpp_maybe',
  [SignatureVerdict.Unverified]: 'help_outline',
  [SignatureVerdict.Unsigned]: 'draw',
};

export const CHANGE_STATUS_LABELS: Readonly<Record<SignatureChangeStatus, string>> = {
  [SignatureChangeStatus.Unchanged]: 'PDF_EDITOR_SIG_CHANGE_NONE',
  [SignatureChangeStatus.Allowed]: 'PDF_EDITOR_SIG_CHANGE_ALLOWED',
  [SignatureChangeStatus.Disallowed]: 'PDF_EDITOR_SIG_CHANGE_DISALLOWED',
  [SignatureChangeStatus.Unknown]: 'PDF_EDITOR_SIG_CHANGE_UNKNOWN',
};

export const CHANGE_KIND_LABELS: Readonly<Record<SignatureChangeKind, string>> = {
  [SignatureChangeKind.LaterSignature]: 'PDF_EDITOR_SIG_KIND_SIGNATURE',
  [SignatureChangeKind.ValidationData]: 'PDF_EDITOR_SIG_KIND_DSS',
  [SignatureChangeKind.FormFill]: 'PDF_EDITOR_SIG_KIND_FORM',
  [SignatureChangeKind.Annotation]: 'PDF_EDITOR_SIG_KIND_ANNOTATION',
  [SignatureChangeKind.Metadata]: 'PDF_EDITOR_SIG_KIND_METADATA',
  [SignatureChangeKind.Content]: 'PDF_EDITOR_SIG_KIND_OTHER',
};
