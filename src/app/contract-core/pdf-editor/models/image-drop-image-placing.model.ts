import type { WritableSignal } from '@angular/core';

/** What placing a pasted or dropped picture needs from the text service. */
export interface ImagePlacing {
  addImage(
    src: string,
    natural: { width: number; height: number },
    at?: { page: number; x: number; y: number }
  ): unknown;
  /** The message the text ribbon shows; the picture tools report their problems through it. */
  readonly dictationError: WritableSignal<string | null>;
}
