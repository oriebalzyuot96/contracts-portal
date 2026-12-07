import type { LtvEntryKind } from '../enums/signature-ltv-ltv-entry-kind.enum';
import type { LtvStanding } from '../enums/signature-ltv-ltv-standing.enum';
import type { TimestampCheck } from '../enums/signature-ltv-timestamp-check.enum';

export interface LtvTimestamp {
  /** Null when the timestamp carries no readable time. */
  readonly time: Date | null;
  /** The name of the authority that issued it; empty when the file does not say. */
  readonly authority: string;
  readonly check: TimestampCheck;
}

export interface LtvRevocation {
  /** Revocation data for this signature is inside the file. */
  readonly embedded: boolean;
  readonly ocspResponses: number;
  readonly revocationLists: number;
}

/** The long-term information of one signature field. */
export interface SignatureLtvInfo {
  readonly fieldName: string;
  readonly kind: LtvEntryKind;
  readonly timestamp: LtvTimestamp | null;
  /** When a later document timestamp was placed over this signature, if one was. */
  readonly documentTimestampAt: Date | null;
  readonly revocation: LtvRevocation;
  readonly standing: LtvStanding;
  /** Part of the signature could not be read, so this information may be incomplete. */
  readonly incomplete: boolean;
}

/** What the long-term information needs from the PDF library. */
export interface LtvLibrary {
  read(bytes: Uint8Array): Promise<readonly SignatureLtvInfo[]>;
}
