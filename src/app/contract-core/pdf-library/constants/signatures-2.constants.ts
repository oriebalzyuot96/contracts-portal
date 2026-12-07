import { HashName } from '../enums/signatures-hash-name.enum';
import { NamedCurve } from '../enums/signatures-named-curve.enum';
import { PublicKeyKind } from '../enums/signatures-public-key-kind.enum';

/** Object identifiers used by CMS, X.509 and PAdES, and what WebCrypto calls the algorithms. */
export const OID = {
  data: '1.2.840.113549.1.7.1',
  signedData: '1.2.840.113549.1.7.2',
  tstInfo: '1.2.840.113549.1.9.16.1.4',

  contentType: '1.2.840.113549.1.9.3',
  messageDigest: '1.2.840.113549.1.9.4',
  signingTime: '1.2.840.113549.1.9.5',
  signingCertificate: '1.2.840.113549.1.9.16.2.12',
  signingCertificateV2: '1.2.840.113549.1.9.16.2.47',
  timeStampToken: '1.2.840.113549.1.9.16.2.14',
  adbeRevocationInfo: '1.2.840.113583.1.1.8',

  sha1: '1.3.14.3.2.26',
  sha224: '2.16.840.1.101.3.4.2.4',
  sha256: '2.16.840.1.101.3.4.2.1',
  sha384: '2.16.840.1.101.3.4.2.2',
  sha512: '2.16.840.1.101.3.4.2.3',

  rsaEncryption: '1.2.840.113549.1.1.1',
  sha1WithRsa: '1.2.840.113549.1.1.5',
  sha256WithRsa: '1.2.840.113549.1.1.11',
  sha384WithRsa: '1.2.840.113549.1.1.12',
  sha512WithRsa: '1.2.840.113549.1.1.13',
  sha224WithRsa: '1.2.840.113549.1.1.14',
  rsassaPss: '1.2.840.113549.1.1.10',
  mgf1: '1.2.840.113549.1.1.8',

  ecPublicKey: '1.2.840.10045.2.1',
  ecdsaWithSha1: '1.2.840.10045.4.1',
  ecdsaWithSha256: '1.2.840.10045.4.3.2',
  ecdsaWithSha384: '1.2.840.10045.4.3.3',
  ecdsaWithSha512: '1.2.840.10045.4.3.4',
  p256: '1.2.840.10045.3.1.7',
  p384: '1.3.132.0.34',
  p521: '1.3.132.0.35',

  keyUsage: '2.5.29.15',
  extKeyUsage: '2.5.29.37',
  basicConstraints: '2.5.29.19',
  subjectKeyIdentifier: '2.5.29.14',
  authorityKeyIdentifier: '2.5.29.35',
} as const;

/** Digest algorithm OIDs WebCrypto can compute. SHA-224 is recognised but unsupported. */
export const HASH_BY_OID: Readonly<Record<string, HashName>> = {
  [OID.sha1]: HashName.Sha1,
  [OID.sha256]: HashName.Sha256,
  [OID.sha384]: HashName.Sha384,
  [OID.sha512]: HashName.Sha512,
};

export const OID_BY_HASH: Readonly<Record<HashName, string>> = {
  [HashName.Sha1]: OID.sha1,
  [HashName.Sha256]: OID.sha256,
  [HashName.Sha384]: OID.sha384,
  [HashName.Sha512]: OID.sha512,
};

export const CURVE_BY_OID: Readonly<
  Record<string, { name: NamedCurve.P256 | NamedCurve.P384 | NamedCurve.P521; size: number }>
> = {
  [OID.p256]: { name: NamedCurve.P256, size: 32 },
  [OID.p384]: { name: NamedCurve.P384, size: 48 },
  [OID.p521]: { name: NamedCurve.P521, size: 66 },
};

/** Signature algorithm OIDs that fix their hash. */
export const SIGNATURE_ALGORITHMS: Readonly<
  Record<string, { kind: PublicKeyKind.Rsa | PublicKeyKind.Ecdsa; hash?: HashName; label: string }>
> = {
  [OID.rsaEncryption]: { kind: PublicKeyKind.Rsa, label: 'RSA' },
  [OID.sha1WithRsa]: { kind: PublicKeyKind.Rsa, hash: HashName.Sha1, label: 'RSA with SHA-1' },
  [OID.sha256WithRsa]: {
    kind: PublicKeyKind.Rsa,
    hash: HashName.Sha256,
    label: 'RSA with SHA-256',
  },
  [OID.sha384WithRsa]: {
    kind: PublicKeyKind.Rsa,
    hash: HashName.Sha384,
    label: 'RSA with SHA-384',
  },
  [OID.sha512WithRsa]: {
    kind: PublicKeyKind.Rsa,
    hash: HashName.Sha512,
    label: 'RSA with SHA-512',
  },
  [OID.ecPublicKey]: { kind: PublicKeyKind.Ecdsa, label: 'ECDSA' },
  [OID.ecdsaWithSha1]: {
    kind: PublicKeyKind.Ecdsa,
    hash: HashName.Sha1,
    label: 'ECDSA with SHA-1',
  },
  [OID.ecdsaWithSha256]: {
    kind: PublicKeyKind.Ecdsa,
    hash: HashName.Sha256,
    label: 'ECDSA with SHA-256',
  },
  [OID.ecdsaWithSha384]: {
    kind: PublicKeyKind.Ecdsa,
    hash: HashName.Sha384,
    label: 'ECDSA with SHA-384',
  },
  [OID.ecdsaWithSha512]: {
    kind: PublicKeyKind.Ecdsa,
    hash: HashName.Sha512,
    label: 'ECDSA with SHA-512',
  },
};

/** Short names of distinguished-name attributes. */
export const DN_NAMES: Readonly<Record<string, string>> = {
  '2.5.4.3': 'CN',
  '2.5.4.4': 'SN',
  '2.5.4.5': 'serialNumber',
  '2.5.4.6': 'C',
  '2.5.4.7': 'L',
  '2.5.4.8': 'ST',
  '2.5.4.9': 'street',
  '2.5.4.10': 'O',
  '2.5.4.11': 'OU',
  '2.5.4.12': 'title',
  '2.5.4.42': 'GN',
  '2.5.4.97': 'organizationIdentifier',
  '1.2.840.113549.1.9.1': 'E',
  '0.9.2342.19200300.100.1.25': 'DC',
  '0.9.2342.19200300.100.1.1': 'UID',
};

export const EXTENDED_KEY_USAGES: Readonly<Record<string, string>> = {
  '1.3.6.1.5.5.7.3.1': 'serverAuth',
  '1.3.6.1.5.5.7.3.2': 'clientAuth',
  '1.3.6.1.5.5.7.3.3': 'codeSigning',
  '1.3.6.1.5.5.7.3.4': 'emailProtection',
  '1.3.6.1.5.5.7.3.8': 'timeStamping',
  '1.3.6.1.5.5.7.3.9': 'OCSPSigning',
  '1.3.6.1.4.1.311.10.3.12': 'documentSigning',
  '1.2.840.113583.1.1.5': 'adobePdfSigning',
  '2.5.29.37.0': 'anyExtendedKeyUsage',
};
