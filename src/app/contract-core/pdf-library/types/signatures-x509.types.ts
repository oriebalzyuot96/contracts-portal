import type { DerNode } from './signatures-der.types';
import type { KeyUsage } from '../enums/signatures-key-usage.enum';

export interface DistinguishedNameAttribute {
  readonly oid: string;
  readonly name: string;
  readonly value: string;
}

export interface AlgorithmIdentifier {
  readonly oid: string;
  /** The parameters element, when present and not NULL. */
  readonly parameters?: DerNode;
}

export interface Certificate {
  /** The whole certificate encoding. */
  readonly der: Uint8Array;
  /** The signed part (TBSCertificate) encoding. */
  readonly tbs: Uint8Array;
  readonly version: number;
  readonly serialNumber: string;
  readonly serialBytes: Uint8Array;
  readonly issuer: string;
  readonly issuerAttributes: readonly DistinguishedNameAttribute[];
  readonly issuerDer: Uint8Array;
  readonly subject: string;
  readonly subjectAttributes: readonly DistinguishedNameAttribute[];
  readonly subjectDer: Uint8Array;
  readonly notBefore?: Date;
  readonly notAfter?: Date;
  /** SubjectPublicKeyInfo encoding, as WebCrypto imports it. */
  readonly spki: Uint8Array;
  readonly publicKeyAlgorithm: AlgorithmIdentifier;
  /** Named curve OID for an EC key. */
  readonly namedCurve?: string;
  /** Modulus size of an RSA key in bits. */
  readonly rsaModulusBits?: number;
  /** Undefined when the certificate has no key usage extension (any usage allowed). */
  readonly keyUsage?: readonly KeyUsage[];
  readonly extendedKeyUsage?: readonly string[];
  readonly isCA: boolean;
  readonly subjectKeyIdentifier?: Uint8Array;
  readonly authorityKeyIdentifier?: Uint8Array;
  readonly signatureAlgorithm: AlgorithmIdentifier;
  readonly signatureValue: Uint8Array;
}

/** A plain summary for reports and the UI. */
export interface CertificateSummary {
  readonly subject: string;
  readonly issuer: string;
  readonly commonName?: string;
  readonly organization?: string;
  readonly serialNumber: string;
  readonly notBefore?: Date;
  readonly notAfter?: Date;
  readonly keyUsage?: readonly KeyUsage[];
  readonly extendedKeyUsage?: readonly string[];
  readonly isCA: boolean;
  readonly selfIssued: boolean;
  readonly publicKey: string;
}
