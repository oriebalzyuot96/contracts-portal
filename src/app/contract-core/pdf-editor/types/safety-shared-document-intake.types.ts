import type { IntakeStatus } from '../enums/safety-shared-intake-status.enum';

export interface IntakeResult {
  readonly status: IntakeStatus;
  /** The bytes for the viewer: the file as given. Null unless the status is `Ready`. */
  readonly bytes: Uint8Array | null;
}

/** How the viewer opens a document, for `openThroughIntake`. */
export interface ViewerIntakeOptions<T> {
  /** Opens the source as the viewer does; with `bytes`, opens those instead. */
  open(bytes?: Uint8Array): Promise<T>;
  /** The source's bytes, fetched only when the viewer could not open it. */
  sourceBytes(): Promise<Uint8Array>;
  /** The bytes of a document the viewer opened. */
  openedBytes(document: T): Promise<Uint8Array>;
  readonly intake: { open(bytes: Uint8Array): Promise<IntakeResult> };
  readonly maxInspectBytes?: number;
}
