import type { PdfContext } from '../context';
import type { Authentication, EncryptionEntries } from '../types/protect.types';

export interface Opened {
  context: PdfContext;
  version: string;
  entries: EncryptionEntries | null;
  authentication: Authentication | null;
}
