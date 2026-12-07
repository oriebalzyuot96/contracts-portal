/** A finished touch on the stage, in screen pixels and milliseconds. */
export interface PresentationTouch {
  readonly dx: number;
  readonly dy: number;
  readonly ms: number;
}

/** The keys of a key press that decide a presentation command. */
export interface PresentationKey {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
}
