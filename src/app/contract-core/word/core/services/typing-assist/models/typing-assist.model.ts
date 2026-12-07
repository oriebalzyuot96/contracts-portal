/** Where the caret is on screen, for the ghost text, the list and the chip. */
export interface CaretSpot {
  x: number;
  y: number;
  height: number;
  rtl: boolean;
  fontPx: number;
  /** The caret's line, for text drawn on it: its top and height in client pixels. */
  lineTop?: number;
  lineHeight?: number;
  /** The font of the text at the caret, so text drawn after it matches. */
  font?: string;
  /** The character before the caret joins the next one (Arabic), so text drawn after it must start joined. */
  joins?: boolean;
}

/** What the suggestions read from the whole document, gathered again once typing pauses. */
export interface DocFacts {
  doc: object;
  /** The editor's change count when gathered. */
  changes: number;
  /** The document defines terms (bold terms in a definitions section). */
  defined: boolean;
  toc: boolean;
  indexed: Set<string>;
  /** Every paragraph's text, joined, and each paragraph's own, as they were when gathered. */
  all: string;
  texts: Map<number, string>;
  /** Occurrences in `all` already counted, kept only as long as these facts. */
  allCounts: Map<string, number>;
  /** For each paragraph, whether the nearest heading before it opens a definitions section; filled only when `defined`. */
  definitions: Map<number, boolean>;
}
