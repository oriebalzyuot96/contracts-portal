/** A paragraph of the document as the book shows it. */
export interface BookBlock {
  text: string;
  rtl: boolean;
  /** Set on the pieces after the first of a paragraph that runs over to the next page. */
  continued: boolean;
}

export interface BookPage {
  blocks: BookBlock[];
}
