/**
 * Reports, per signature, what long-term validation material the document carries: a signature
 * timestamp or document timestamp (with its imprint checked), revocation data in the DSS or in
 * the CMS, and whether a later document timestamp covers it. It does not validate certificates,
 * OCSP responses or CRLs; that is left to the verifier and the backend.
 */
import { PdfDocument } from '../document';
import { PdfArray, PdfHexString, PdfName, PdfNumber, PdfString } from '../objects';
import { parseSignedData } from '../signatures/cms';
import type { SignedData } from '../types/signatures-cms.types';
import { SignatureSubFilter } from '../enums/signatures-signature-sub-filter.enum';
import { Asn1Error, CmsFormatError } from '../signatures/errors';
import { findSignatureFields } from '../signatures/fields';
import type { SignatureFieldInfo } from '../types/signatures-fields.types';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';
import { OID } from '../constants/signatures-2.constants';
import { countTaggedSequence } from './der-helpers';
import { readDss, vriKey } from './dss';
import { ImprintStatus } from '../enums/ltv-imprint-status.enum';
import { LtvLevel } from '../enums/ltv-level.enum';
import { LtvProblemCode } from '../enums/ltv-problem-code.enum';
import { LtvSignatureKind } from '../enums/ltv-signature-kind.enum';
import { TimestampKind } from '../enums/ltv-timestamp-kind.enum';
import type {
  DocumentSecurityStore,
  LtvReport,
  LtvSignatureReport,
  RevocationSummary,
  SignatureMaterial,
  TimestampReport,
} from '../types/ltv.types';
import { reportTimestamp, tryParseTimestampToken } from './timestamp';
import type { Draft } from '../models/ltv-draft.model';

/** The /Contents and /ByteRange of the value of a signature field, when they are usable. */
export function signatureMaterial(
  field: SignatureFieldInfo,
  fileLength: number
): SignatureMaterial {
  const sig = field.signature;
  const base = { fieldName: field.name, ref: field.signatureRef };
  if (!sig) return base;
  const subFilter = sig.lookupMaybe('SubFilter', PdfName)?.value;
  const raw = sig.lookupMaybe('Contents', PdfHexString) ?? sig.lookupMaybe('Contents', PdfString);
  const contents =
    raw && raw.bytes.length <= SIGNATURE_LIMITS.maxContentsBytes ? raw.bytes : undefined;
  const array = sig.lookupMaybe('ByteRange', PdfArray);
  let byteRange: [number, number, number, number] | undefined;
  if (array?.size() === 4) {
    const values = [0, 1, 2, 3].map(i => {
      const item = sig.resolver.lookup(array.get(i));
      return item instanceof PdfNumber ? item.value : NaN;
    });
    const [start, length, resume, rest] = values;
    const whole = values.every(v => Number.isInteger(v) && v >= 0);
    if (whole && start === 0 && resume >= length && resume + rest <= fileLength) {
      byteRange = [start, length, resume, rest];
    }
  }
  return { ...base, subFilter, contents, byteRange };
}

function coveredParts(
  bytes: Uint8Array,
  range: readonly [number, number, number, number]
): Uint8Array[] {
  return [
    bytes.subarray(range[0], range[0] + range[1]),
    bytes.subarray(range[2], range[2] + range[3]),
  ];
}

function cmsRevocation(signedData: SignedData): { ocsps: number; crls: number } {
  let ocsps = 0;
  let crls = 0;
  for (const signer of signedData.signerInfos) {
    for (const attribute of signer.signedAttributes) {
      if (attribute.oid !== OID.adbeRevocationInfo) continue;
      for (const value of attribute.values) {
        crls += countTaggedSequence(value, 0);
        ocsps += countTaggedSequence(value, 1);
      }
    }
  }
  return { ocsps, crls };
}
function noteTimestamp(draft: Draft, report: TimestampReport): void {
  draft.timestamp = report;
  if (report.imprint === ImprintStatus.Mismatch) {
    draft.problems.push(LtvProblemCode.TimestampImprintMismatch);
  }
  if (report.imprint === ImprintStatus.UnsupportedDigest) {
    draft.problems.push(LtvProblemCode.TimestampDigestUnsupported);
  }
  if (!report.info.genTime) draft.problems.push(LtvProblemCode.TimestampWithoutTime);
}

async function examine(field: SignatureFieldInfo, bytes: Uint8Array): Promise<Draft> {
  const material = signatureMaterial(field, bytes.length);
  const draft: Draft = {
    material,
    kind: LtvSignatureKind.Unsigned,
    cms: { ocsps: 0, crls: 0 },
    problems: [],
  };
  if (!field.signature) return draft;
  const isDocumentTimestamp = material.subFilter === SignatureSubFilter.Rfc3161;
  draft.kind = isDocumentTimestamp
    ? LtvSignatureKind.DocumentTimestamp
    : LtvSignatureKind.Signature;
  if (!material.byteRange) draft.problems.push(LtvProblemCode.ByteRangeInvalid);
  if (!material.contents) {
    draft.problems.push(LtvProblemCode.ContentsUnreadable);
    return draft;
  }
  draft.vriKey = await vriKey(material.contents);
  const parts = material.byteRange ? coveredParts(bytes, material.byteRange) : undefined;
  if (isDocumentTimestamp) {
    const info = tryParseTimestampToken(material.contents);
    if (info) noteTimestamp(draft, await reportTimestamp(TimestampKind.Document, info, parts));
    else draft.problems.push(LtvProblemCode.TimestampUnreadable);
    return draft;
  }
  let signedData: SignedData;
  try {
    signedData = parseSignedData(material.contents);
    draft.cms = cmsRevocation(signedData);
  } catch (error) {
    if (!(error instanceof Asn1Error || error instanceof CmsFormatError)) throw error;
    draft.problems.push(LtvProblemCode.CmsUnreadable);
    return draft;
  }
  const signer = signedData.signerInfos.find(info => info.timestampToken);
  if (signer?.timestampToken) {
    const info = tryParseTimestampToken(signer.timestampToken);
    if (info) {
      noteTimestamp(
        draft,
        await reportTimestamp(TimestampKind.Signature, info, [signer.signature])
      );
    } else {
      draft.problems.push(LtvProblemCode.TimestampUnreadable);
    }
  }
  return draft;
}

function revocationOf(draft: Draft, dss: DocumentSecurityStore | undefined): RevocationSummary {
  const entry = draft.vriKey ? dss?.vri.find(item => item.key === draft.vriKey) : undefined;
  return {
    hasVri: !!entry,
    vriCerts: entry?.certs.length ?? 0,
    vriOcsps: entry?.ocsps.length ?? 0,
    vriCrls: entry?.crls.length ?? 0,
    cmsOcsps: draft.cms.ocsps,
    cmsCrls: draft.cms.crls,
    dssOcsps: dss?.ocsps.length ?? 0,
    dssCrls: dss?.crls.length ?? 0,
  };
}

const revisionEnd = (material: SignatureMaterial): number | undefined =>
  material.byteRange ? material.byteRange[2] + material.byteRange[3] : undefined;

/** Time of the earliest sound document timestamp that covers a revision longer than `end`. */
function laterTimestamp(drafts: readonly Draft[], end: number | undefined): Date | undefined {
  if (end === undefined) return undefined;
  let best: Date | undefined;
  for (const draft of drafts) {
    const covered = revisionEnd(draft.material);
    const time = draft.timestamp?.info.genTime;
    const sound =
      draft.kind === LtvSignatureKind.DocumentTimestamp &&
      draft.timestamp?.imprint === ImprintStatus.Match;
    if (!sound || !time || covered === undefined || covered <= end) continue;
    if (!best || time < best) best = time;
  }
  return best;
}

function finish(
  draft: Draft,
  drafts: readonly Draft[],
  dss: DocumentSecurityStore | undefined
): LtvSignatureReport {
  const revocation = revocationOf(draft, dss);
  const coveredAt = laterTimestamp(drafts, revisionEnd(draft.material));
  const own = draft.timestamp?.imprint === ImprintStatus.Match && !!draft.timestamp.info.genTime;
  const hasTimestamp = own || !!coveredAt;
  const hasRevocationData =
    revocation.vriOcsps + revocation.vriCrls + revocation.cmsOcsps + revocation.cmsCrls > 0;
  let level = LtvLevel.Basic;
  if (hasTimestamp) level = LtvLevel.Timestamped;
  if (hasTimestamp && hasRevocationData) level = coveredAt ? LtvLevel.Archival : LtvLevel.LongTerm;
  return {
    fieldName: draft.material.fieldName,
    kind: draft.kind,
    subFilter: draft.material.subFilter,
    vriKey: draft.vriKey,
    signedRevisionLength: revisionEnd(draft.material),
    timestamp: draft.timestamp,
    coveredByDocumentTimestampAt: coveredAt,
    hasTimestamp,
    hasRevocationData,
    revocation,
    level,
    problems: draft.problems,
  };
}

/**
 * The LTV report of a document. Throws only the load errors of the engine for a file it cannot
 * open; everything about a signature is reported in its `problems`.
 */
export async function ltvReport(input: Uint8Array | PdfDocument): Promise<LtvReport> {
  const doc =
    input instanceof PdfDocument
      ? input
      : await PdfDocument.load(input, { updateMetadata: false, ignoreEncryption: true });
  const bytes = doc.context.bytes;
  const problems: LtvProblemCode[] = [];
  let dss: DocumentSecurityStore | undefined;
  try {
    dss = readDss(doc);
  } catch {
    problems.push(LtvProblemCode.DssUnreadable);
  }
  if (dss?.unreadable) problems.push(LtvProblemCode.DssUnreadable);
  const drafts: Draft[] = [];
  for (const field of findSignatureFields(doc)) drafts.push(await examine(field, bytes));
  return {
    signatures: drafts.map(draft => finish(draft, drafts, dss)),
    hasDss: !!dss,
    dss: {
      certs: dss?.certs.length ?? 0,
      ocsps: dss?.ocsps.length ?? 0,
      crls: dss?.crls.length ?? 0,
      vri: dss?.vri.length ?? 0,
    },
    problems,
  };
}
