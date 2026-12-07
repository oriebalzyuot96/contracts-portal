/** One stop of a guided tour: the element it points at, and the translation keys of its texts. */
export interface TourStep {
  /** CSS selector, looked up inside the tour's root. A step whose target is not on screen is left out. */
  readonly target: string;
  readonly title: string;
  readonly text: string;
}

export enum TourEnd {
  Done = 'done',
  Skipped = 'skipped',
  /** None of the steps had a target on screen, so nothing was shown. */
  Empty = 'empty',
}

export interface TourBox {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface TourFrame {
  readonly spot: TourBox;
  /** Inline style that places the card beside the spot. */
  readonly card: string;
}

export interface TourStop {
  readonly step: TourStep;
  readonly element: Element;
}
