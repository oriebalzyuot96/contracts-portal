/** The part of a picture, as shares of its width and height, that holds content. */
export interface ContentFractions {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
