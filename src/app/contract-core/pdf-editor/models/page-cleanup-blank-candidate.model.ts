export interface BlankCandidate {
  readonly page: number;
  /** Fields placed on the page; such a page is listed but never removed from here. */
  readonly fields: number;
}
