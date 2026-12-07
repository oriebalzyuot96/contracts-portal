export interface SaveRequest {
  readonly canSaveIncrementally: boolean;
  /** The file is signed and was read from an intact index. */
  readonly signed: boolean;
}
