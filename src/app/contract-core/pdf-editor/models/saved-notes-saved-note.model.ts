/** A sticky note written in the PDF file: where it is in the page's annotations, its words and state. */
export interface SavedNote {
  readonly page: number;
  readonly index: number;
  readonly text: string;
  readonly resolved: boolean;
}
