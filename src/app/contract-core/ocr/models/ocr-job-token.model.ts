/** Handed to every job; `isCancelled` flips when the caller cancels or the queue is cleared. */
export interface OcrJobToken {
  isCancelled(): boolean;
}
