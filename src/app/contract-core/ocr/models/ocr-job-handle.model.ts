export interface OcrJobHandle<T> {
  readonly result: Promise<T>;
  cancel(): void;
}
