import type { SignerInfo } from './signatures-cms.types';
import type { ChainLinkStatus } from '../enums/signatures-chain-link-status.enum';
import type { ChangeKind } from '../enums/signatures-change-kind.enum';
import type { SignatureProblemCode } from '../enums/signatures-signature-problem-code.enum';
import type { SignatureStatus } from '../enums/signatures-signature-status.enum';
import type { SignatureWarningCode } from '../enums/signatures-signature-warning-code.enum';
import type { TrustStatus } from '../enums/signatures-trust-status.enum';
import type { ModificationReport } from './signatures-modifications.types';
import type { Certificate, CertificateSummary } from './signatures-x509.types';

export interface SignatureIssue<C extends string> {
  readonly code: C;
  readonly message: string;
}

export interface ChainLink {
  readonly certificate: CertificateSummary;
  /** Outcome of checking this certificate's signature with the next certificate's key. */
  readonly issuerSignature: ChainLinkStatus;
}

export interface TimestampReport {
  readonly genTime?: Date;
  /** The timestamp covers this signature and its own signature verifies; only then is its time used. */
  readonly reliable: boolean;
  readonly imprintMatches: boolean;
  readonly signatureValid: boolean | null;
  readonly authority?: CertificateSummary;
}

export interface PdfSignatureReport {
  readonly fieldName: string;
  /**
   * The overall verdict short of trust. Valid only when the signed bytes are intact, the
   * signature value checks out against the signer certificate, nothing weak was relied on, and
   * every change made after signing is one the signature permits. Invalid when a check failed or
   * the document was changed in a way that is not permitted. Indeterminate when something could
   * not be checked (unsupported or weak algorithm, missing certificate, changes that could not be
   * analysed). Unsigned for an empty signature field. Trust in the certificate is never part of it.
   */
  readonly status: SignatureStatus;
  /** The outcome of the cryptographic checks alone, ignoring later changes. */
  readonly cryptographicStatus: SignatureStatus;
  readonly filter?: string;
  readonly subFilter?: string;
  readonly byteRange?: readonly number[];
  /** Length of the revision the signature covers (end of the byte range). */
  readonly signedRevisionLength?: number;
  /** Whether the byte range reaches the end of the file. */
  readonly coversWholeDocument: boolean;
  readonly integrity: {
    readonly byteRange: boolean;
    /** Message digest (and timestamp imprint / SHA-1 content) matches; null when not applicable. */
    readonly digest: boolean | null;
    readonly signature: boolean | null;
  };
  readonly digestAlgorithm?: string;
  readonly signatureAlgorithm?: string;
  /** signingTime signed attribute. */
  readonly signingTime?: Date;
  /** /M in the signature dictionary (claimed by the signing software, not signed). */
  readonly claimedSigningTime?: Date;
  readonly name?: string;
  readonly reason?: string;
  readonly location?: string;
  readonly contactInfo?: string;
  readonly signer?: CertificateSummary;
  /** Signer first, then each issuer found in the CMS. */
  readonly chain: readonly ChainLink[];
  readonly trust: TrustStatus;
  readonly timestamp?: TimestampReport;
  readonly modifiedAfterSigning: boolean;
  readonly modification: ModificationReport;
  readonly problems: readonly SignatureIssue<SignatureProblemCode>[];
  readonly warnings: readonly SignatureIssue<SignatureWarningCode>[];
}

/** A signature an earlier revision of the file carried that the final revision no longer lists. */
export interface RemovedSignature {
  readonly fieldName: string;
  readonly byteRange: readonly number[];
  /** Length of the revision that still had it. */
  readonly revisionLength: number;
}

export interface PdfSignaturesReport {
  readonly fileLength: number;
  readonly signatures: readonly PdfSignatureReport[];
  /** Signatures dropped by a later update; a file that lost a signature is not a clean unsigned file. */
  readonly removedSignatures: readonly RemovedSignature[];
  /** At least one signature, every one `valid`, and none removed. Trust is still not evaluated. */
  readonly allValid: boolean;
}

export interface VerifyOptions {
  /** Change kinds accepted after signing; by default derived from DocMDP (P=2 when absent). */
  readonly allowedChanges?: readonly ChangeKind[];
  /** Override for the decoded /Contents ceiling. */
  readonly maxContentsBytes?: number;
}

export interface ByteRangeCheck {
  ok: boolean;
  range?: number[];
  /** The two signed ranges, as views of the file. */
  parts?: [Uint8Array, Uint8Array];
  contents?: Uint8Array;
  end?: number;
}

export interface CmsCheck {
  digest: boolean | null;
  signature: boolean | null;
  indeterminate: boolean;
  /** SHA-1 or a short RSA key was relied on. */
  weak: boolean;
  /** The signed attributes name another certificate than the one that verified the signature. */
  certificateMismatch: boolean;
  signer?: Certificate;
  signerInfo?: SignerInfo;
  digestAlgorithm?: string;
  signatureAlgorithm?: string;
}

/** What the checks on the CMS value and the bytes it covers found. */
export interface CryptographicResult {
  status: SignatureStatus;
  integrity: PdfSignatureReport['integrity'];
  digestAlgorithm?: string;
  signatureAlgorithm?: string;
  signingTime?: Date;
  signer?: CertificateSummary;
  chain: ChainLink[];
  timestamp?: TimestampReport;
}
