import type { Matrix } from '../graphics';
import type { PdfDict, PdfStream } from '../objects';
import type { Rect } from '../page';
import type { ClipRule } from '../enums/content-clip-rule.enum';
import type { ContentEventKind } from '../enums/content-event-kind.enum';
import type { MarkedContentEdge } from '../enums/content-marked-content-edge.enum';
import type { FontDecoder } from '../content/font';
import type { DecodedGlyph } from './content-font.types';
import type { Point, Quad } from './content-geometry.types';
import type { ContentOp, InlineImage } from './content-lexer.types';

export interface GraphicsState {
  ctm: Matrix;
  font: FontDecoder | null;
  fontName: string;
  fontSize: number;
  charSpacing: number;
  wordSpacing: number;
  /** Horizontal scaling as a factor (Tz / 100). */
  hScale: number;
  leading: number;
  rise: number;
  renderMode: number;
}

export interface ShownGlyph extends DecodedGlyph {
  /** The glyph's box in page space (bottom-left, bottom-right, top-right, top-left along the text). */
  readonly quad: Quad;
  /** For a glyph without width: a box of half an em used for hit-testing instead of `quad`. */
  readonly hitQuad?: Quad;
  /** The glyph origin on the baseline, in page space. */
  readonly origin: Point;
  /** The font size as it appears on the page. */
  readonly size: number;
  /** For TJ: the array element the glyph came from; 0 otherwise. */
  readonly element: number;
  /** Offset of the glyph's code in that element's string. */
  readonly byteOffset: number;
  /** Direction of the baseline on the page, in degrees (0 = left to right). */
  readonly angle: number;
}

/** A marked-content sequence open while something is painted. */
export interface OpenMarkedContent {
  /** Index of its BMC or BDC operator. */
  readonly opIndex: number;
  readonly tag: string;
  readonly mcid: number | undefined;
}

export interface ShowEvent {
  readonly kind: ContentEventKind.Show;
  readonly opIndex: number;
  readonly op: ContentOp;
  readonly state: Readonly<GraphicsState>;
  readonly glyphs: ShownGlyph[];
  /** The strings shown, in order; for TJ, the array items (numbers are kerning). */
  readonly elements: (Uint8Array | number)[];
  /** The text matrix when the operator started (after the line move of ' and "). */
  readonly tmStart: Matrix;
  /** Marked-content sequences open around the text, outermost first. */
  readonly markedContent: readonly OpenMarkedContent[];
}

export interface ImageEvent {
  readonly kind: ContentEventKind.Image;
  readonly opIndex: number;
  readonly ctm: Matrix;
  /** The image's unit square on the page. */
  readonly quad: Quad;
  readonly name?: string;
  readonly stream?: PdfStream;
  readonly inline?: InlineImage;
}

export interface PathEvent {
  readonly kind: ContentEventKind.Path;
  /** The painting operator's index; construction operators run from `startIndex`. */
  readonly opIndex: number;
  readonly startIndex: number;
  readonly ctm: Matrix;
  readonly paint: string;
  readonly clip: ClipRule | null;
  /** Points of each subpath in page space (curve control points included). */
  readonly subpaths: Point[][];
  /** Indices of the operators that built each subpath. */
  readonly subpathOps: number[][];
  readonly bounds: Rect;
}

export interface FormEvent {
  readonly kind: ContentEventKind.Form;
  readonly opIndex: number;
  readonly name: string;
  readonly stream: PdfStream;
  /** The CTM at `Do`, before the form's /Matrix. */
  readonly ctm: Matrix;
  readonly state: Readonly<GraphicsState>;
  readonly markedContent: readonly OpenMarkedContent[];
}

export interface MarkedContentEvent {
  readonly kind: ContentEventKind.MarkedContent;
  readonly edge: MarkedContentEdge;
  readonly opIndex: number;
  readonly tag: string;
  /** The property list: written inline, or the /Properties resource it names. */
  readonly properties: PdfDict | undefined;
  /** The /Properties resource name, when the property list is one. */
  readonly propertiesName: string | undefined;
  readonly mcid: number | undefined;
}

/** Receives glyphs as numbers, without an object per glyph (used by text extraction). */
export interface GlyphSink {
  /** A text-showing operator starts. */
  run(opIndex: number, state: Readonly<GraphicsState>): void;
  /** `corners`: the quad's 8 coordinates then the origin; the buffer is reused, copy what you keep. */
  glyph(glyph: DecodedGlyph, corners: Float64Array, size: number, angle: number): void;
}

export interface ContentVisitor {
  /** When set, glyphs go here and no show events are sent. */
  glyphSink?: GlyphSink;
  show?(event: ShowEvent): void;
  image?(event: ImageEvent): void;
  path?(event: PathEvent): void;
  shading?(opIndex: number, ctm: Matrix): void;
  markedContent?(event: MarkedContentEvent): void;
  /** Return true for the interpreter to enter the form itself. */
  form?(event: FormEvent): boolean;
}
