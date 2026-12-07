import type { PdfRef } from '../objects';
import type { HashName } from '../enums/signatures-hash-name.enum';
import type { CertificateSummary } from './signatures-x509.types';
import type { ImprintStatus } from '../enums/ltv-imprint-status.enum';
import type { LtvLevel } from '../enums/ltv-level.enum';
import type { LtvProblemCode } from '../enums/ltv-problem-code.enum';
import type { LtvSignatureKind } from '../enums/ltv-signature-kind.enum';
import type { TimestampKind } from '../enums/ltv-timestamp-kind.enum';

/** The TSTInfo of an RFC 3161 timestamp token, with what the token says about its signer. */
export interface TimestampTokenInfo {
  readonly version: number;
  /** The TSA policy under which the token was issued (dotted OID). */
  readonly policy: string;
  /** Digest algorithm of the message imprint (dotted OID). */
  readonly hashAlgorithmOid: string;
  /** The same as a WebCrypto name; undefined when the engine cannot compute it. */
  readonly hashName?: HashName;
  readonly messageImprint: Uint8Array;
  /** Serial number as lowercase hex. */
  readonly serialNumber: string;
  /** Undefined when the token's time is not a valid GeneralizedTime. */
  readonly genTime?: Date;
  /** Declared accuracy in milliseconds, when the token states one. */
  readonly accuracyMs?: number;
  readonly ordering: boolean;
  /** Nonce as lowercase hex, when present. */
  readonly nonce?: string;
  /** The certificate the token's SignerInfo names, when the token carries it. */
  readonly tsaCertificate?: CertificateSummary;
  /** Certificates embedded in the token. */
  readonly certificateCount: number;
}

/** A timestamp found in a document, with the result of its imprint check. */
export interface TimestampReport {
  readonly kind: TimestampKind;
  readonly info: TimestampTokenInfo;
  readonly imprint: ImprintStatus;
}

/** Validation data as raw DER items. */
export interface ValidationData {
  readonly certs?: readonly Uint8Array[];
  readonly ocsps?: readonly Uint8Array[];
  readonly crls?: readonly Uint8Array[];
}

/** Validation data for one signature, keyed by its VRI key or by the signature value itself. */
export interface SignatureValidationData extends ValidationData {
  /** The VRI key (uppercase hex SHA-1 of the signature /Contents), when already known. */
  readonly vriKey?: string;
  /** The signature's /Contents bytes as stored (padding included); hashed to make the key. */
  readonly signatureContents?: Uint8Array;
  /** Time the validation data was collected (/TU). */
  readonly createdAt?: Date;
}

export interface DssWriteInput extends ValidationData {
  readonly signatures?: readonly SignatureValidationData[];
}

export interface DssWriteResult {
  /** The file with the DSS appended as an incremental update. */
  readonly pdf: Uint8Array;
  readonly certsAdded: number;
  readonly ocspsAdded: number;
  readonly crlsAdded: number;
  /** VRI keys created or extended. */
  readonly vriKeys: readonly string[];
  /** False when everything was already present (the input bytes are returned untouched). */
  readonly changed: boolean;
}

export interface VriEntry {
  readonly key: string;
  readonly certs: readonly Uint8Array[];
  readonly ocsps: readonly Uint8Array[];
  readonly crls: readonly Uint8Array[];
  /** /TU: when the entry was created. */
  readonly createdAt?: Date;
  /** /TS: a timestamp token over the entry, undecoded. */
  readonly timestamp?: Uint8Array;
}

export interface DocumentSecurityStore {
  readonly certs: readonly Uint8Array[];
  readonly ocsps: readonly Uint8Array[];
  readonly crls: readonly Uint8Array[];
  readonly vri: readonly VriEntry[];
  /** Entries dropped because they could not be read or exceeded a limit. */
  readonly unreadable: number;
}

export interface RevocationSummary {
  /** A VRI entry exists for this signature. */
  readonly hasVri: boolean;
  readonly vriCerts: number;
  readonly vriOcsps: number;
  readonly vriCrls: number;
  /** OCSP responses and CRLs inside the CMS (adbe-revocationInfoArchival). */
  readonly cmsOcsps: number;
  readonly cmsCrls: number;
  /** Document-wide DSS totals (not tied to this signature). */
  readonly dssOcsps: number;
  readonly dssCrls: number;
}

export interface LtvSignatureReport {
  readonly fieldName: string;
  readonly kind: LtvSignatureKind;
  readonly subFilter?: string;
  /** Key under which this signature's VRI entry is or would be stored. */
  readonly vriKey?: string;
  /** Length of the file revision the signature covers. */
  readonly signedRevisionLength?: number;
  /** The signature timestamp, or the token itself for a document timestamp. */
  readonly timestamp?: TimestampReport;
  /** Time of the first later document timestamp whose byte range covers this signature. */
  readonly coveredByDocumentTimestampAt?: Date;
  readonly hasTimestamp: boolean;
  /** Revocation data is embedded for this signature (its VRI entry or inside its CMS). */
  readonly hasRevocationData: boolean;
  readonly revocation: RevocationSummary;
  readonly level: LtvLevel;
  readonly problems: readonly LtvProblemCode[];
}

export interface LtvReport {
  readonly signatures: readonly LtvSignatureReport[];
  readonly hasDss: boolean;
  readonly dss: {
    readonly certs: number;
    readonly ocsps: number;
    readonly crls: number;
    readonly vri: number;
  };
  readonly problems: readonly LtvProblemCode[];
}

export interface DocumentTimestampOptions {
  /** Field name; default the first free `TimestampN`. */
  readonly fieldName?: string;
  /** Bytes reserved for the token. Default 16384. */
  readonly placeholderBytes?: number;
  /** Page the invisible widget is attached to. Default 0. */
  readonly pageIndex?: number;
}

export interface PreparedDocumentTimestamp {
  /** The PDF with the byte range filled in and the /Contents placeholder still zero. */
  readonly pdf: Uint8Array;
  readonly byteRange: readonly [number, number, number, number];
  readonly placeholderBytes: number;
  readonly fieldName: string;
  /** Exactly the bytes the timestamp covers. */
  readonly signedBytes: Uint8Array;
  /** The message imprint to send to the timestamp authority. Default SHA-256. */
  digest(hash?: HashName): Promise<Uint8Array>;
  /** Whether a token returned by the authority is a timestamp over these bytes. */
  check(token: Uint8Array): Promise<TimestampReport>;
  /** The final PDF with the token (hex text or DER bytes) written into the placeholder. */
  inject(token: string | Uint8Array): Uint8Array;
}

/** A signature dictionary's raw material, as the LTV code reads it. */
export interface SignatureMaterial {
  readonly fieldName: string;
  readonly ref?: PdfRef;
  readonly subFilter?: string;
  /** /Contents as stored (padding included). */
  readonly contents?: Uint8Array;
  readonly byteRange?: readonly [number, number, number, number];
}
