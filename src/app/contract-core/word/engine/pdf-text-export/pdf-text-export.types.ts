import type { DocxDocument } from '../document';
import type { LayoutResult, Seg } from '../layout';
import type { Paragraph } from '../model';
import type { PageFill } from '../page-fill';
import type {
  FallbackReason,
  FontClass,
  FontFace,
  ImageQuality,
  MissingGlyphAction,
  PdfComments,
  PdfaLevel,
  PdfRenderMode,
  StoryKind,
} from './pdf-text-export.enum';

/** A page copy to export, sized in CSS pixels at 100 %. */
export interface ExportPage {
  el: HTMLElement;
  /** The page the copy was made from, whose canvases hold the drawn pixels. */
  source: HTMLElement;
  width: number;
  height: number;
}

/** The editor root's class and style, which the page copies are drawn inside. */
export interface ExportFrame {
  className: string;
  style: string;
}

export interface PdfMeta {
  title: string;
  author: string;
  /** BCP 47 language; when absent the document's own language is used. */
  lang?: string;
}

/** Reads a bundled font file. */
export type FontLoader = (face: FontFace) => Promise<Uint8Array>;

/** Reads the bytes of a picture source (a blob:, data: or deferred URL); null when it cannot. */
export type PictureLoader = (
  src: string,
  widthPx: number,
  heightPx: number
) => Promise<Uint8Array | null>;

/** What the text writer draws from: the printed layout and the document it was made from. */
export interface TextExportSource {
  layout: LayoutResult;
  doc: DocxDocument;
  /** Outline level of a heading paragraph (0 for Heading 1), null for any other paragraph. */
  headingLevel: (p: Paragraph) => number | null;
  /** Page copies for pages drawn as pictures; without them every page is drawn as text. */
  pages?: ExportPage[];
  frame?: ExportFrame;
}

/** A comment placed on the page its anchor is drawn on. */
export interface ExportComment {
  /** 0-based index among the exported pages. */
  pageIndex: number;
  /** Top of the anchor's line in layout pixels from the page top. */
  y: number;
  author: string;
  date: string;
  text: string;
  /** Replies, oldest first. */
  replies: { author: string; text: string }[];
}

/** Text drawn faintly over every page. */
export interface PdfWatermark {
  text: string;
  /** #RRGGBB. */
  color: string;
  /** 0 to 1. */
  opacity: number;
  diagonal: boolean;
}

/** Passwords and rights the file is encrypted with (AES-256). */
export interface PdfProtection {
  /** Needed to open the file; empty opens without a password. */
  openPassword: string;
  /** Lifts the restrictions; a random one nobody knows is made when left empty. */
  permissionsPassword: string;
  allowPrint: boolean;
  allowCopy: boolean;
  allowModify: boolean;
  allowAnnotate: boolean;
}

export interface TextExportOptions {
  /** Write the structure tree and the tagged-PDF mark; on unless set to false (an archive is always tagged). */
  tagged?: boolean;
  imageQuality?: ImageQuality;
  watermark?: PdfWatermark | null;
  comments?: { mode: PdfComments; items: ExportComment[] };
  protect?: PdfProtection | null;
  mode?: PdfRenderMode;
  missingGlyphs?: MissingGlyphAction;
  /** Page colour as #RRGGBB; null or absent leaves the page white. */
  paper?: string | null;
  /** Gradient or picture behind the page, over the colour; its picture is read through `pictures`. */
  paperFill?: PageFill | null;
  /** Write the outline (bookmarks) from the headings; on unless set to false. */
  outline?: boolean;
  /** Write PDF/A-2 (output intent, XMP identification, file id, no object streams). */
  archive?: boolean;
  fonts?: FontLoader;
  pictures?: PictureLoader;
  onProgress?: (done: number, total: number) => void;
  /** Longest stretch of drawing, in milliseconds, before the writer yields to the page. */
  sliceMs?: number;
  /** Creation date written to the file. */
  now?: Date;
}

export interface FallbackEntry {
  /** 1-based page. */
  page: number;
  reason: FallbackReason;
  /** The characters, font or picture concerned. */
  detail: string;
}

/** Which bundled face stood in for a document font, and on how many runs. */
export interface FontUse {
  family: string;
  face: FontFace;
  runs: number;
}

export interface TextExportReport {
  mode: PdfRenderMode;
  pages: number;
  /** 1-based pages drawn as pictures. */
  rasterPages: number[];
  fallbacks: FallbackEntry[];
  fonts: FontUse[];
  /** The language written to the catalog. */
  lang: string;
  /** Conformance claimed in the XMP of an archival export. */
  pdfa: PdfaLevel | null;
  /** Characters drawn as the font's empty box (pages kept as text without a picture copy). */
  notdef: string[];
}

export interface TextExportResult {
  bytes: Uint8Array;
  report: TextExportReport;
}

/** A row of the document-font table. */
export interface FontMapping {
  /** Lower-case family names as documents write them. */
  names: readonly string[];
  fontClass: FontClass;
}

/** Ascent and descent of a document font as the browser lays it out, in ems. */
export interface FontMetrics {
  ascent: number;
  descent: number;
}

/** A piece of one segment drawn in one direction, placed along its line. */
export interface LineItem {
  seg: Seg;
  segIndex: number;
  /** Offsets of the piece inside the segment's text. */
  from: number;
  to: number;
  /** Logical text of the piece. */
  text: string;
  rtl: boolean;
  /** Left edge from the line's origin, in layout pixels. */
  x: number;
  width: number;
}

/** Where a paragraph sits in the document, for its tags. */
export interface ParagraphRole {
  story: StoryKind;
  /** 1 to 6 for headings. */
  heading: number | null;
  /** Key of the list the paragraph is an item of (numId), null when not a list item. */
  list: string | null;
  /** Table cells around the paragraph, outermost first. */
  cells: CellPlace[];
}

export interface CellPlace {
  table: number;
  row: number;
  cell: number;
  header: boolean;
}

/** A link's span inside a paragraph, in model offsets. */
export interface LinkSpan {
  start: number;
  end: number;
  url: string | null;
  /** Bookmark name of an internal link. */
  anchor: string | null;
}

/** An outline entry found while drawing. */
export interface HeadingMark {
  title: string;
  level: number;
  pageIndex: number;
  /** Top of the heading in PDF points from the page bottom. */
  top: number;
}
