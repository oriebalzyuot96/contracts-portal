import type { SignatureChangeKind } from '../enums/signatures-signature-change-kind.enum';
import type { SignatureChangeStatus } from '../enums/signatures-signature-change-status.enum';
import type { SignatureVerdict } from '../enums/signatures-signature-verdict.enum';
import type { SignaturesBannerTone } from '../enums/signatures-banner-tone.enum';

/** One signature field of the open document, as the panel shows it. */
export interface SignatureView {
  readonly id: string;
  readonly fieldName: string;
  readonly verdict: SignatureVerdict;
  readonly signerName: string | null;
  readonly issuerName: string | null;
  readonly signingTime: Date | null;
  /** The time comes from the signing software's own note, not from the signed data. */
  readonly signingTimeClaimed: boolean;
  readonly reason: string | null;
  readonly location: string | null;
  readonly digestAlgorithm: string | null;
  readonly changeStatus: SignatureChangeStatus;
  readonly changeKinds: readonly SignatureChangeKind[];
  /** Pages (1-based) the signature's field appears on; empty for an invisible signature. */
  readonly pages: readonly number[];
  /** Nothing was added to the file after this signature. */
  readonly coversWholeDocument: boolean;
}

export interface SignaturesBanner {
  readonly tone: SignaturesBannerTone;
  readonly messageKey: string;
}

/** What is asked before a save that rewrites a signed file. */
export interface SaveGuardRequest {
  /** The change can be appended after the signed content instead. */
  readonly incrementalOffered: boolean;
  readonly signatureCount: number;
}

export interface SaveGuardOptions {
  /** Whether this change can be written as an incremental update at all. */
  readonly incrementalPossible: boolean;
}

/**
 * The fields of the library's signature report this feature reads. Codes are compared by their
 * written values, so the adapter keeps working while the library's own types are still moving.
 */
export interface SignatureReportSource {
  readonly fieldName: string;
  readonly status: string;
  readonly coversWholeDocument: boolean;
  readonly digestAlgorithm?: string;
  readonly signingTime?: Date;
  readonly claimedSigningTime?: Date;
  readonly name?: string;
  readonly reason?: string;
  readonly location?: string;
  readonly signer?: {
    readonly subject: string;
    readonly issuer: string;
    readonly commonName?: string;
    readonly organization?: string;
  };
  readonly chain: readonly {
    readonly certificate: { readonly commonName?: string; readonly subject: string };
  }[];
  readonly modifiedAfterSigning: boolean;
  readonly modification: {
    readonly status: string;
    readonly changes: readonly { readonly kind: string }[];
  };
  readonly problems: readonly { readonly code: string }[];
  readonly warnings: readonly { readonly code: string }[];
}
