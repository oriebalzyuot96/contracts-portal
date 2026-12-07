import { PdfArray, PdfRef, type PdfDict, type PdfDocument } from '@contract-core/pdf-library';
import { findSignatureFields } from '@contract-core/pdf-library/signatures/fields';
import { SignatureChangeKind } from '../../enums/signatures-signature-change-kind.enum';
import { SignatureChangeStatus } from '../../enums/signatures-signature-change-status.enum';
import { SignatureVerdict } from '../../enums/signatures-signature-verdict.enum';
import { SignaturesBannerTone } from '../../enums/signatures-banner-tone.enum';
import type { SignatureReportSource, SignaturesBanner, SignatureView } from '../../types/signatures.types';

const STATUS_INVALID = 'invalid';
const STATUS_VALID = 'valid';
const STATUS_UNSIGNED = 'unsigned';
const PROBLEM_DIGEST_MISMATCH = 'digest-mismatch';
const PROBLEM_MODIFIED_LATER = 'modified-after-signing';
const WEAK_WARNINGS: ReadonlySet<string> = new Set(['weak-digest', 'weak-signature-algorithm']);

const CHANGE_STATUS: Readonly<Record<string, SignatureChangeStatus>> = {
  unmodified: SignatureChangeStatus.Unchanged,
  allowed: SignatureChangeStatus.Allowed,
  disallowed: SignatureChangeStatus.Disallowed,
  unknown: SignatureChangeStatus.Unknown,
};

const CHANGE_KIND: Readonly<Record<string, SignatureChangeKind>> = {
  signature: SignatureChangeKind.LaterSignature,
  dss: SignatureChangeKind.ValidationData,
  'form-fill': SignatureChangeKind.FormFill,
  annotation: SignatureChangeKind.Annotation,
  metadata: SignatureChangeKind.Metadata,
  other: SignatureChangeKind.Content,
};

const KIND_ORDER: readonly SignatureChangeKind[] = [
  SignatureChangeKind.Content,
  SignatureChangeKind.Annotation,
  SignatureChangeKind.FormFill,
  SignatureChangeKind.LaterSignature,
  SignatureChangeKind.Metadata,
  SignatureChangeKind.ValidationData,
];

/**
 * The verdict on the signature itself. A change made after signing is reported apart from it (as
 * the change status), also when the library folds that change into an invalid status.
 */
export function verdictOf(report: SignatureReportSource): SignatureVerdict {
  if (report.status === STATUS_UNSIGNED) return SignatureVerdict.Unsigned;
  const problems = report.problems.map(problem => problem.code);
  const onlyChangedLater =
    problems.length > 0 && problems.every(code => code === PROBLEM_MODIFIED_LATER);
  if (report.status === STATUS_INVALID && !onlyChangedLater) {
    return problems.includes(PROBLEM_DIGEST_MISMATCH)
      ? SignatureVerdict.InvalidDigest
      : SignatureVerdict.Invalid;
  }
  if (report.status !== STATUS_VALID && report.status !== STATUS_INVALID)
    return SignatureVerdict.Unverified;
  return report.warnings.some(warning => WEAK_WARNINGS.has(warning.code))
    ? SignatureVerdict.WeakAlgorithm
    : SignatureVerdict.Valid;
}

/** The common name of a distinguished name such as `CN=Alice, O=Acme`, or the whole name. */
export function commonNameOf(distinguishedName: string): string {
  const match = /(?:^|,\s*)CN=((?:\\.|[^,\\])+)/.exec(distinguishedName);
  return (match ? match[1].replace(/\\(.)/g, '$1') : distinguishedName).trim();
}

function changeKindsOf(report: SignatureReportSource): SignatureChangeKind[] {
  const found = new Set(
    report.modification.changes.map(
      change => CHANGE_KIND[change.kind] ?? SignatureChangeKind.Content
    )
  );
  return KIND_ORDER.filter(kind => found.has(kind));
}

export function signatureViewOf(
  report: SignatureReportSource,
  pages: readonly number[] = []
): SignatureView {
  const signed = report.status !== STATUS_UNSIGNED;
  const issuer =
    report.chain[1]?.certificate.commonName ??
    (report.signer ? commonNameOf(report.signer.issuer) : null);
  const signer =
    report.signer?.commonName ??
    (report.signer ? commonNameOf(report.signer.subject) : null) ??
    report.name ??
    null;
  return {
    id: report.fieldName,
    fieldName: report.fieldName,
    verdict: verdictOf(report),
    signerName: signer || null,
    issuerName: issuer || null,
    signingTime: report.signingTime ?? report.claimedSigningTime ?? null,
    signingTimeClaimed: !report.signingTime && !!report.claimedSigningTime,
    reason: report.reason || null,
    location: report.location || null,
    digestAlgorithm: report.digestAlgorithm ?? null,
    changeStatus: signed
      ? (CHANGE_STATUS[report.modification.status] ?? SignatureChangeStatus.Unknown)
      : SignatureChangeStatus.Unchanged,
    changeKinds: signed ? changeKindsOf(report) : [],
    pages,
    coversWholeDocument: report.coversWholeDocument,
  };
}

function annotationsHold(
  page: PdfDict,
  widget: { readonly ref?: PdfRef; readonly dict: PdfDict }
): boolean {
  const annotations = page.lookupMaybe('Annots', PdfArray);
  if (!annotations) return false;
  for (let index = 0; index < annotations.size(); index++) {
    const entry = annotations.get(index);
    if (entry === widget.dict) return true;
    if (widget.ref && entry instanceof PdfRef && entry.objectNumber === widget.ref.objectNumber)
      return true;
  }
  return false;
}

/** For each signature field, the pages (1-based) its widgets are on. */
export function signaturePagesOf(document: PdfDocument): Map<string, number[]> {
  const pages = document.getPages();
  const byObject = new Map(pages.map((page, index) => [page.ref.objectNumber, index + 1]));
  const found = new Map<string, number[]>();
  for (const field of findSignatureFields(document)) {
    const numbers = new Set<number>();
    for (const widget of field.widgets) {
      const rect = widget.dict.lookupMaybe('Rect', PdfArray)?.asNumbers() ?? [];
      const visible = rect.length === 4 && rect[0] !== rect[2] && rect[1] !== rect[3];
      if (!visible) continue;
      const owner = widget.dict.get('P');
      const direct = owner instanceof PdfRef ? byObject.get(owner.objectNumber) : undefined;
      const page =
        direct ?? pages.findIndex(candidate => annotationsHold(candidate.node, widget)) + 1;
      if (page > 0) numbers.add(page);
    }
    found.set(
      field.name,
      [...numbers].sort((a, b) => a - b)
    );
  }
  return found;
}

const INVALID_VERDICTS: ReadonlySet<SignatureVerdict> = new Set([
  SignatureVerdict.Invalid,
  SignatureVerdict.InvalidDigest,
]);

/** The banner for the whole document: the worst finding wins. */
export function bannerOf(signatures: readonly SignatureView[]): SignaturesBanner {
  if (signatures.some(signature => INVALID_VERDICTS.has(signature.verdict))) {
    return { tone: SignaturesBannerTone.Danger, messageKey: 'PDF_EDITOR_SIG_BANNER_INVALID' };
  }
  if (signatures.some(signature => signature.changeStatus === SignatureChangeStatus.Disallowed)) {
    return { tone: SignaturesBannerTone.Danger, messageKey: 'PDF_EDITOR_SIG_BANNER_CHANGED' };
  }
  if (signatures.some(signature => signature.changeStatus === SignatureChangeStatus.Allowed)) {
    return {
      tone: SignaturesBannerTone.Warning,
      messageKey: 'PDF_EDITOR_SIG_BANNER_CHANGED_ALLOWED',
    };
  }
  if (signatures.some(signature => signature.changeStatus === SignatureChangeStatus.Unknown)) {
    return {
      tone: SignaturesBannerTone.Warning,
      messageKey: 'PDF_EDITOR_SIG_BANNER_CHANGE_UNKNOWN',
    };
  }
  return { tone: SignaturesBannerTone.None, messageKey: '' };
}
