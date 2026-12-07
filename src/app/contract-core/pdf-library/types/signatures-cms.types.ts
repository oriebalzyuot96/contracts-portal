import type { DerNode } from './signatures-der.types';
import type { AlgorithmIdentifier, Certificate } from './signatures-x509.types';

export interface SignerIdentifier {
  readonly issuerDer?: Uint8Array;
  readonly serialBytes?: Uint8Array;
  readonly subjectKeyIdentifier?: Uint8Array;
}

export interface CmsAttribute {
  readonly oid: string;
  readonly values: readonly DerNode[];
}

/** The certificate a signer bound into its signed attributes (ESS signing-certificate, v1 or v2). */
export interface EssCertificateId {
  /** OID of the hash algorithm (SHA-1 for v1, SHA-256 unless stated for v2). */
  readonly hashOid: string;
  readonly certificateHash: Uint8Array;
}

export interface SignerInfo {
  readonly version: number;
  readonly sid: SignerIdentifier;
  readonly digestAlgorithm: AlgorithmIdentifier;
  /** Signed attributes re-tagged as a SET, which is what the signature covers; undefined when absent. */
  readonly signedAttributesDer?: Uint8Array;
  readonly signedAttributes: readonly CmsAttribute[];
  readonly unsignedAttributes: readonly CmsAttribute[];
  readonly signatureAlgorithm: AlgorithmIdentifier;
  readonly signature: Uint8Array;
  readonly messageDigest?: Uint8Array;
  readonly contentType?: string;
  readonly signingTime?: Date;
  readonly hasSigningCertificateAttribute: boolean;
  /** Undefined when the attribute is absent or unreadable. */
  readonly signingCertificate?: EssCertificateId;
  readonly hasTimestampToken: boolean;
  /** The signature timestamp token (unsigned attribute), undecoded. */
  readonly timestampToken?: Uint8Array;
  /** Whether the signed attributes used a BER indefinite length (the re-encoding may then differ). */
  readonly berSignedAttributes: boolean;
}

export interface TstInfo {
  readonly hashAlgorithm: AlgorithmIdentifier;
  readonly messageImprint: Uint8Array;
  readonly genTime?: Date;
}

export interface SignedData {
  readonly version: number;
  readonly digestAlgorithms: readonly AlgorithmIdentifier[];
  readonly encapsulatedContentType: string;
  /** Encapsulated content; undefined for a detached signature. */
  readonly encapsulatedContent?: Uint8Array;
  readonly certificates: readonly Certificate[];
  /** Certificates that could not be parsed (counted, not fatal). */
  readonly unreadableCertificates: number;
  readonly signerInfos: readonly SignerInfo[];
  /** Decoded TSTInfo when the content is a timestamp token. */
  readonly tstInfo?: TstInfo;
  /** Bytes after the ContentInfo that are not zero padding. */
  readonly trailingGarbage: boolean;
}
