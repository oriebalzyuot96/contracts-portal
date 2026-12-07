/** One OfficeArt shape (OfficeArtSpContainer) of the document's drawings. */
export interface EscherShape {
  spid: number;
  /** msospt shape type: 202 is a text box, 75 a picture frame. */
  type: number;
  /** FSP flags (group, child, deleted…). */
  flags: number;
  /** Simple (non-complex) property values by property id. */
  props: Map<number, number>;
  /** OfficeArtClientTextbox: the text id, as lTxid. */
  clientTextId: number | null;
}

/** FSPA ([MS-DOC] 2.9.88): where a floating shape is anchored and drawn, in twips. */
export interface Fspa {
  /** Absolute character position of the anchor (a 0x08 character). */
  cp: number;
  spid: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** 0 margin, 1 page, 2 column. */
  bx: number;
  /** 0 margin, 1 page, 2 paragraph. */
  by: number;
  /** 0 around, 1 top and bottom, 2 square, 3 none, 4 tight, 5 through. */
  wr: number;
  /** 0 both sides, 1 left, 2 right, 3 largest. */
  wrk: number;
  belowText: boolean;
}

/** A text box story: [start, end) of the document text, the final paragraph mark included. */
export interface TextBoxStory {
  start: number;
  end: number;
  /** FTXBXS.lid: the spid of the shape that shows it. */
  lid: number;
  header: boolean;
}

/** What the drawing reader found in a document. */
export interface DocDrawings {
  shapes: Map<number, EscherShape>;
  /** Offsets of the FBSE records of the blip store, in the table stream; pib n is entry n - 1. */
  blips: number[];
  /** Anchors by absolute character position. */
  anchors: Map<number, Fspa>;
  textBoxes: TextBoxStory[];
}
