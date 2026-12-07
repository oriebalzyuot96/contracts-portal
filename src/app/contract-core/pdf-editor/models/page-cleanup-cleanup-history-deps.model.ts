import type { PdfExternalHistory } from './external-history-pdf-external-history.model';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { FieldSnapshot } from './page-cleanup-field-snapshot.model';

export interface CleanupHistoryDeps {
  readonly history: PdfExternalHistory | null | undefined;
  /** The open document as it is now. */
  readDocument(): Promise<Uint8Array | null>;
  fields(): readonly FieldSnapshot[];
  /** Swaps the document for `bytes` without recording a step. */
  restoreDocument(bytes: Uint8Array): Promise<boolean>;
  restoreFields(fields: readonly FieldSnapshot[]): void;
  /** Every field as it is now, with all its data. */
  fullFields?(): readonly FieldInterfaceNew[];
  /** Adds back the given fields where they are missing. */
  putBack?(fields: readonly FieldInterfaceNew[]): void;
  /** Makes the edit without recording a step. */
  run(confirmed: boolean): Promise<boolean>;
}
