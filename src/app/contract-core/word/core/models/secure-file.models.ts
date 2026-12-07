import { PasswordAsk } from '../enums/password-ask.enum';

export interface PasswordRequest {
  ask: PasswordAsk;
  fileName: string;
  /** The last password typed was wrong. */
  wrong: boolean;
  busy: boolean;
}

/** An opened file: its package bytes and the password it was encrypted with, if any. */
export interface UnlockedFile {
  data: Uint8Array;
  password: string | null;
}
