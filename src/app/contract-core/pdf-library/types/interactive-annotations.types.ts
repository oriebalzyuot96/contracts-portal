import type { PdfColor } from '../graphics';
import type { PdfDict, PdfRef } from '../objects';
import type { PdfFont, PdfImage, Rect } from '../page';
import type { DestinationInput, ResolvedDestination } from './interactive-destinations.types';
import type { AnnotationSubtype } from '../enums/interactive-annotation-subtype.enum';
import type { LineEnding } from '../enums/interactive-line-ending.enum';
import type { LinkHighlight } from '../enums/interactive-link-highlight.enum';
import type { StampIcon } from '../enums/interactive-stamp-icon.enum';
import type { TextAlignment } from '../enums/interactive-text-alignment.enum';
import type { TextNoteIcon } from '../enums/interactive-text-note-icon.enum';

export interface Point {
  x: number;
  y: number;
}

export interface AnnotationInfo {
  pageIndex: number;
  /** Position in the page's /Annots array. */
  index: number;
  ref?: PdfRef;
  dict: PdfDict;
  /** The /Subtype as written (one of {@link AnnotationSubtype} for known types). */
  subtype: AnnotationSubtype | string;
  rect?: Rect;
  contents?: string;
  /** /T: the author of a markup annotation (the partial name of a widget). */
  author?: string;
  subject?: string;
  /** /NM, the annotation's unique name. */
  name?: string;
  modified?: Date;
  created?: Date;
  color?: PdfColor;
  interiorColor?: PdfColor;
  opacity?: number;
  /** Annotation flags; test them with `hasAnnotationFlag`. */
  flags: number;
  hasAppearance: boolean;
  quadPoints?: number[];
  inkList?: number[][];
  /** Line annotations: x1 y1 x2 y2. */
  line?: number[];
  /** Polygon and PolyLine annotations: x y pairs. */
  vertices?: number[];
  lineEndings?: string[];
  uri?: string;
  /** True when the link's URI is not http, https, mailto or tel (javascript:, file:, ...). */
  unsafeUri?: boolean;
  /** The /A action type (URI, GoTo, JavaScript, Launch, ...). */
  action?: string;
  /** Whether the annotation has additional actions (/AA). */
  hasAdditionalActions: boolean;
  destination?: ResolvedDestination;
  /** Text notes: shown open. */
  open?: boolean;
  /** The icon name (/Name) of text notes and stamps. */
  icon?: string;
  /** Whether the annotation has a /Popup. */
  hasPopup: boolean;
}

export interface AnnotationCommon {
  contents?: string;
  author?: string;
  subject?: string;
  color?: PdfColor;
  /** 0 to 1. */
  opacity?: number;
  /** Default now. */
  modified?: Date;
  /** /NM; a unique name is made when left out. */
  name?: string;
  /** Annotation flags; default print. */
  flags?: number;
}

export interface TextNoteOptions extends AnnotationCommon {
  x: number;
  y: number;
  icon?: TextNoteIcon;
  open?: boolean;
  /** The pop-up window: a rectangle, true for one beside the note (the default), false for none. */
  popup?: Rect | boolean;
}

export interface FreeTextOptions extends AnnotationCommon {
  rect: Rect;
  text: string;
  fontSize?: number;
  textColor?: PdfColor;
  borderWidth?: number;
  font?: PdfFont;
  alignment?: TextAlignment;
}

/** Quadrilateral corners as QuadPoints orders them: upper left, upper right, lower left, lower right. */
export type Quad = [number, number, number, number, number, number, number, number];

export type TextMarkupSubtype =
  | AnnotationSubtype.Highlight
  | AnnotationSubtype.Underline
  | AnnotationSubtype.StrikeOut
  | AnnotationSubtype.Squiggly;

export interface TextMarkupOptions extends AnnotationCommon {
  rects?: Rect[];
  quads?: Quad[];
}

export type ShapeSubtype = AnnotationSubtype.Square | AnnotationSubtype.Circle;

export interface ShapeOptions extends AnnotationCommon {
  rect: Rect;
  borderWidth?: number;
  interiorColor?: PdfColor;
  dashArray?: number[];
}

export interface InkOptions extends AnnotationCommon {
  paths: Point[][];
  borderWidth?: number;
}

export interface LineOptions extends AnnotationCommon {
  start: Point;
  end: Point;
  borderWidth?: number;
  /** Endings at the start and the end. Default none. */
  lineEndings?: [LineEnding, LineEnding];
  /** Fill of closed arrows, circles, squares and diamonds. */
  interiorColor?: PdfColor;
  dashArray?: number[];
}

export type PolySubtype = AnnotationSubtype.Polygon | AnnotationSubtype.PolyLine;

export interface PolyOptions extends AnnotationCommon {
  vertices: Point[];
  borderWidth?: number;
  /** Polygons: the fill. PolyLines: the fill of the endings. */
  interiorColor?: PdfColor;
  /** PolyLines only. */
  lineEndings?: [LineEnding, LineEnding];
  dashArray?: number[];
}

export interface LinkOptions {
  rect: Rect;
  /** An http, https, mailto or tel address; other schemes are refused. */
  uri?: string;
  destination?: DestinationInput;
  borderWidth?: number;
  color?: PdfColor;
  contents?: string;
  highlight?: LinkHighlight;
}

export interface StampOptions extends AnnotationCommon {
  rect: Rect;
  icon?: StampIcon | string;
  label?: string;
  image?: PdfImage;
  font?: PdfFont;
}

export interface AnnotationPosition {
  pageIndex: number;
  index: number;
}

export interface RemoveAnnotationOptions {
  /** Remove form field widgets too. Default false. */
  force?: boolean;
}

export interface FlattenAnnotationsOptions {
  /** One page; every page when left out. */
  pageIndex?: number;
  /** Only these subtypes. */
  subtypes?: readonly (AnnotationSubtype | string)[];
  /** Widgets too (normally flattened through PdfForm, which also removes the fields). Default false. */
  includeWidgets?: boolean;
}

export interface FlattenAnnotationsResult {
  flattened: number;
  kept: number;
}
