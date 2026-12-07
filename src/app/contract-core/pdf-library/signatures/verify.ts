/**
 * Verifies the digital signatures of a PDF: byte range layout, CMS structure, message digest,
 * signature value (WebCrypto) and what changed after each signed revision. The certificate chain
 * found in the CMS is reported, and each link's signature is checked, but trust in the root (and
 * revocation) is not evaluated here: that is the backend's decision.
 */
import { PdfDocument } from '../document';
import { XrefEntryKind } from '../enums/xref-entry-kind.enum';
import { PdfDict, PdfHexString, PdfName, PdfString, type PdfObject } from '../objects';
import { ascii, indexOfBytes } from '../parser';
import { checkByteRange } from './byte-range';
import { parseSignedData } from './cms';
import type { SignedData } from '../types/signatures-cms.types';
import { buildChain, checkCertificateUse, checkSignedData, checkTimestamp } from './cms-check';
import { sameBytes } from './der';
import { digest } from './digest';
import { HashName } from '../enums/signatures-hash-name.enum';
import { ModificationStatus } from '../enums/signatures-modification-status.enum';
import { SignatureProblemCode } from '../enums/signatures-signature-problem-code.enum';
import { SignatureStatus } from '../enums/signatures-signature-status.enum';
import { SignatureSubFilter } from '../enums/signatures-signature-sub-filter.enum';
import { SignatureWarningCode } from '../enums/signatures-signature-warning-code.enum';
import { TrustStatus } from '../enums/signatures-trust-status.enum';
import { Asn1Error, CmsFormatError } from './errors';
import { findSignatureFields } from './fields';
import type { SignatureFieldInfo } from '../types/signatures-fields.types';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';
import { analyzeModifications, docMdpPermissionOf } from './modifications';
import type { ModificationReport } from '../types/signatures-modifications.types';
import { HASH_BY_OID } from '../constants/signatures-2.constants';
import { findRemovedSignatures } from './removed-signatures';
import { ReportBuilder } from './report-builder';
import type {
  ByteRangeCheck,
  ChainLink,
  CryptographicResult,
  PdfSignatureReport,
  PdfSignaturesReport,
  TimestampReport,
  VerifyOptions,
} from '../types/signatures-verify.types';
import { summarizeCertificate } from './x509';

const SUPPORTED_SUBFILTERS = new Set<string>(Object.values(SignatureSubFilter));
const END_OF_OBJECT = ascii('endobj');

const UNMODIFIED: ModificationReport = {
  status: ModificationStatus.Unmodified,
  revisionsAfter: 0,
  allowedKinds: [],
  changes: [],
};

function text(value: PdfObject | undefined): string | undefined {
  return value instanceof PdfString || value instanceof PdfHexString
    ? value.decodeText()
    : undefined;
}

/**
 * Whether the signature dictionary is the object the /Contents hole sits in. A copy of a signed
 * dictionary placed elsewhere repeats the byte range without being covered by it.
 */
function dictionaryHoldsHole(
  doc: PdfDocument,
  bytes: Uint8Array,
  field: SignatureFieldInfo,
  range: readonly number[]
): boolean {
  const holder = field.signatureRef ?? field.ref;
  const entry = holder ? doc.context.xrefEntries().get(holder.objectNumber) : undefined;
  if (entry?.kind !== XrefEntryKind.Offset || entry.offset >= range[1]) return false;
  return indexOfBytes(bytes, END_OF_OBJECT, entry.offset) >= range[2];
}

async function checkModifications(
  doc: PdfDocument,
  bytes: Uint8Array,
  sig: PdfDict,
  range: ByteRangeCheck,
  options: VerifyOptions,
  out: ReportBuilder
): Promise<ModificationReport> {
  if (!range.ok || range.end === undefined) return UNMODIFIED;
  const certifying = doc.catalog.lookupMaybe('Perms', PdfDict)?.lookupMaybe('DocMDP', PdfDict);
  const permission = docMdpPermissionOf(certifying) ?? docMdpPermissionOf(sig);
  const modification = await analyzeModifications(doc, bytes, range.end, {
    permission,
    allowedKinds: options.allowedChanges,
  });
  if (modification.status === ModificationStatus.Disallowed) {
    const kinds = new Set(
      modification.changes.filter(c => !modification.allowedKinds.includes(c.kind)).map(c => c.kind)
    );
    out.problem(
      SignatureProblemCode.ModifiedAfterSigning,
      `The document was changed after signing in ways the signature does not permit (${[...kinds].join(', ')})`
    );
  } else if (modification.status === ModificationStatus.Unknown) {
    out.problem(
      SignatureProblemCode.ModificationAnalysisIncomplete,
      modification.reason ?? 'Changes after signing could not be classified'
    );
  }
  return modification;
}

function overallStatus(crypto: SignatureStatus, modification: ModificationStatus): SignatureStatus {
  if (crypto === SignatureStatus.Invalid || modification === ModificationStatus.Disallowed)
    return SignatureStatus.Invalid;
  if (crypto === SignatureStatus.Indeterminate || modification === ModificationStatus.Unknown)
    return SignatureStatus.Indeterminate;
  return SignatureStatus.Valid;
}

/** The checks on the CMS value and the bytes it covers. */
async function checkCryptography(
  subFilter: string,
  range: ByteRangeCheck,
  claimedTime: Date | undefined,
  out: ReportBuilder
): Promise<CryptographicResult> {
  const parts = range.parts ?? [];
  let sd: SignedData;
  try {
    sd = parseSignedData(range.contents ?? new Uint8Array(0));
  } catch (error) {
    if (!(error instanceof Asn1Error || error instanceof CmsFormatError)) throw error;
    out.problem(
      SignatureProblemCode.CmsUnreadable,
      `The signature value is not readable CMS: ${error.message}`
    );
    return {
      status: SignatureStatus.Invalid,
      integrity: { byteRange: true, digest: false, signature: null },
      chain: [],
    };
  }
  if (sd.trailingGarbage)
    out.warn(
      SignatureWarningCode.TrailingDataInContents,
      'The /Contents value holds data after the CMS structure'
    );

  const cms = await checkSignedData(sd, parts, out);
  let digestOk = cms.digest;
  let weak = cms.weak;
  if (sd.encapsulatedContent && digestOk !== false) {
    let bound = false;
    let imprintHash: HashName | undefined;
    if (subFilter === SignatureSubFilter.Rfc3161 && sd.tstInfo) {
      imprintHash = HASH_BY_OID[sd.tstInfo.hashAlgorithm.oid];
      bound =
        !!imprintHash && sameBytes(sd.tstInfo.messageImprint, await digest(imprintHash, parts));
    } else if (subFilter === SignatureSubFilter.Pkcs7Sha1) {
      imprintHash = HashName.Sha1;
      bound = sameBytes(sd.encapsulatedContent, await digest(HashName.Sha1, parts));
    }
    if (imprintHash === HashName.Sha1 && !weak) {
      weak = true;
      out.problem(
        SignatureProblemCode.WeakAlgorithm,
        'The signed bytes are bound to the signature by a SHA-1 digest'
      );
    }
    if (!bound)
      out.problem(
        SignatureProblemCode.DigestMismatch,
        imprintHash
          ? 'The digest inside the signature does not match the signed bytes'
          : 'A detached signature type carries encapsulated content'
      );
    digestOk = bound;
  }
  if (
    subFilter === SignatureSubFilter.CadesDetached &&
    cms.signerInfo &&
    !cms.signerInfo.hasSigningCertificateAttribute
  )
    out.warn(
      SignatureWarningCode.SigningCertificateAttributeMissing,
      'A CAdES signature should carry the signing-certificate-v2 attribute'
    );

  let chain: ChainLink[] = [];
  let timestamp: TimestampReport | undefined;
  if (cms.signerInfo?.timestampToken)
    timestamp = await checkTimestamp(cms.signerInfo.timestampToken, cms.signerInfo.signature, out);
  if (cms.signer) {
    chain = await buildChain(sd, cms.signer, out);
    const timestampTime = timestamp?.reliable ? timestamp.genTime : undefined;
    checkCertificateUse(
      cms.signer,
      timestampTime ?? cms.signerInfo?.signingTime ?? claimedTime,
      out
    );
  }
  const failed = digestOk === false || cms.signature === false || cms.certificateMismatch;
  const unsure = cms.indeterminate || cms.signature === null || weak;
  return {
    status: failed
      ? SignatureStatus.Invalid
      : unsure
        ? SignatureStatus.Indeterminate
        : SignatureStatus.Valid,
    integrity: { byteRange: true, digest: digestOk, signature: cms.signature },
    digestAlgorithm: cms.digestAlgorithm,
    signatureAlgorithm: cms.signatureAlgorithm,
    signingTime: cms.signerInfo?.signingTime,
    signer: cms.signer ? summarizeCertificate(cms.signer) : undefined,
    chain,
    timestamp,
  };
}

async function verifyField(
  doc: PdfDocument,
  bytes: Uint8Array,
  field: SignatureFieldInfo,
  options: VerifyOptions,
  seen: Set<string>
): Promise<PdfSignatureReport> {
  const out = new ReportBuilder();
  const sig = field.signature;
  if (!sig) {
    return {
      fieldName: field.name,
      status: SignatureStatus.Unsigned,
      cryptographicStatus: SignatureStatus.Unsigned,
      coversWholeDocument: false,
      integrity: { byteRange: false, digest: null, signature: null },
      chain: [],
      trust: TrustStatus.NotEvaluated,
      modifiedAfterSigning: false,
      modification: UNMODIFIED,
      problems: [],
      warnings: [],
    };
  }
  const subFilter = sig.lookupMaybe('SubFilter', PdfName)?.value;
  const claimedSigningTime = (
    sig.lookupMaybe('M', PdfString) ?? sig.lookupMaybe('M', PdfHexString)
  )?.decodeDate();
  const range = checkByteRange(
    bytes,
    sig,
    options.maxContentsBytes ?? SIGNATURE_LIMITS.maxContentsBytes,
    out
  );
  let crypto: CryptographicResult;
  if (!range.ok || !range.range) {
    crypto = {
      status: SignatureStatus.Invalid,
      integrity: { byteRange: false, digest: null, signature: null },
      chain: [],
    };
  } else if (!dictionaryHoldsHole(doc, bytes, field, range.range)) {
    out.problem(
      SignatureProblemCode.SignatureDictionaryMisplaced,
      'The signature dictionary is not the object its /ByteRange leaves a hole in (a copied signature)'
    );
    crypto = {
      status: SignatureStatus.Invalid,
      integrity: { byteRange: false, digest: null, signature: null },
      chain: [],
    };
  } else if (seen.has(range.range.join(' '))) {
    out.problem(
      SignatureProblemCode.DuplicateSignature,
      'Another signature field already uses this signature'
    );
    crypto = {
      status: SignatureStatus.Invalid,
      integrity: { byteRange: true, digest: null, signature: null },
      chain: [],
    };
  } else if (!subFilter || !SUPPORTED_SUBFILTERS.has(subFilter)) {
    out.problem(
      SignatureProblemCode.UnsupportedSubfilter,
      `Signatures of type ${subFilter ?? '(none)'} are not supported`
    );
    crypto = {
      status: SignatureStatus.Indeterminate,
      integrity: { byteRange: true, digest: null, signature: null },
      chain: [],
    };
  } else {
    seen.add(range.range.join(' '));
    crypto = await checkCryptography(subFilter, range, claimedSigningTime, out);
  }
  const modification = await checkModifications(doc, bytes, sig, range, options, out);
  const { status: cryptographicStatus, ...details } = crypto;
  return {
    fieldName: field.name,
    filter: sig.lookupMaybe('Filter', PdfName)?.value,
    subFilter,
    claimedSigningTime,
    name: text(sig.lookup('Name')),
    reason: text(sig.lookup('Reason')),
    location: text(sig.lookup('Location')),
    contactInfo: text(sig.lookup('ContactInfo')),
    trust: TrustStatus.NotEvaluated,
    status: overallStatus(cryptographicStatus, modification.status),
    cryptographicStatus,
    byteRange: range.range,
    signedRevisionLength: range.end,
    coversWholeDocument: range.ok && range.end === bytes.length,
    modifiedAfterSigning: modification.status !== ModificationStatus.Unmodified,
    modification,
    problems: out.problems,
    warnings: out.warnings,
    ...details,
  };
}

/**
 * Verifies every signature field of the PDF. Throws only for a file the engine cannot open at all
 * (`PdfParseError`, `PdfLimitError`); signature-level failures are reported, never thrown.
 */
export async function verifyPdfSignatures(
  input: Uint8Array | PdfDocument,
  options: VerifyOptions = {}
): Promise<PdfSignaturesReport> {
  const doc =
    input instanceof PdfDocument
      ? input
      : await PdfDocument.load(input, { updateMetadata: false, ignoreEncryption: true });
  const bytes = doc.context.bytes;
  const signatures: PdfSignatureReport[] = [];
  const seen = new Set<string>();
  for (const field of findSignatureFields(doc))
    signatures.push(await verifyField(doc, bytes, field, options, seen));
  const removedSignatures = await findRemovedSignatures(
    bytes,
    signatures.map(s => s.byteRange)
  );
  const signed = signatures.filter(s => s.status !== SignatureStatus.Unsigned);
  return {
    fileLength: bytes.length,
    signatures,
    removedSignatures,
    allValid:
      signed.length > 0 &&
      removedSignatures.length === 0 &&
      signed.every(s => s.status === SignatureStatus.Valid),
  };
}
