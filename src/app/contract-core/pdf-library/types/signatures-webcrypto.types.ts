import type { HashName } from '../enums/signatures-hash-name.enum';
import type { SignatureCheckOutcome } from '../enums/signatures-signature-check-outcome.enum';
import type { AlgorithmIdentifier } from './signatures-x509.types';

export type SignatureCheck =
  | {
      readonly outcome: SignatureCheckOutcome.Valid | SignatureCheckOutcome.Invalid;
      readonly algorithm: string;
      readonly hash: HashName;
    }
  | {
      readonly outcome: SignatureCheckOutcome.Unsupported;
      readonly algorithm: string;
      readonly reason: string;
    };

export interface PublicKeyInfo {
  readonly spki: Uint8Array;
  readonly publicKeyAlgorithm: AlgorithmIdentifier;
  readonly namedCurve?: string;
}

export interface PssParams {
  hash: HashName;
  saltLength: number;
}
