import type { StructureType } from '../enums/structure-type.enum';
import type { Matrix } from '../graphics';
import type { PdfDict, PdfRef, PdfStream } from '../objects';
import type { PdfPage, Rect } from '../page';
import type { ContentOp } from './content-lexer.types';
import type { GlyphStore } from '../content/glyph-store';
import type { TextLine } from './content-text.types';
import type { AltSource, ArtifactReason, AutoTagWarning, FieldNameSource, FormXObjectHandling, PendingInput, TitleSource } from '../enums/accessibility-autotag-report.enum';
import type { AtomKind } from '../enums/accessibility-atom-kind.enum';

export interface AutoTagOptions {
  /** Rebuild the structure of a file that is already tagged. Default false (such files are refused). */
  replace?: boolean;
  /** BCP 47 language of the document; by default the majority script decides (ar or `latinLang`). */
  lang?: string;
  /** Title to write when the document has none; by default the first H1. */
  title?: string;
  /** Language of Latin-script text. Default `en`. */
  latinLang?: string;
  /** Language of Arabic-script text. Default `ar`. */
  arabicLang?: string;
  /** Add bookmarks from the headings when the document has none. Default true. */
  bookmarks?: boolean;
}

export interface AutoTagFigure {
  /** 0-based page. */
  page: number;
  /** The figure's box in PDF user space. */
  rect: Rect;
  /** Written alternative text; empty until a person supplies it. */
  alt: string;
  altSource: AltSource;
  /** True when the alternative text is a guess (from a caption) to be confirmed. */
  guessed: boolean;
}

export interface AutoTagField {
  /** The field's full name. */
  name: string;
  /** The accessible name (/TU) the field now has. */
  accessibleName: string;
  source: FieldNameSource;
}

export interface AutoTagTable {
  page: number;
  rows: number;
  columns: number;
  /** Found from drawn rules (true) or from column alignment alone (false). */
  ruled: boolean;
  /** The header row is bold; otherwise the first row was assumed to be the header. */
  boldHeader: boolean;
}

export interface AutoTagFormXObject {
  page: number;
  /** The resource name the page draws it with. */
  name: string;
  handling: FormXObjectHandling;
}

export interface AutoTagNotice {
  code: AutoTagWarning;
  message: string;
  page?: number;
}

export interface AutoTagPending {
  input: PendingInput;
  message: string;
  page?: number;
}

/** What auto-tagging did, and what is left for a person to do. */
export interface AutoTagReport {
  pages: number;
  /** Structure elements created, per role. */
  elements: Partial<Record<StructureType, number>>;
  /** Painted runs marked as artifacts, per reason. */
  artifacts: Partial<Record<ArtifactReason, number>>;
  /** 0-based pages without text: tagged as figures only, they need OCR. */
  needsOcr: number[];
  figures: AutoTagFigure[];
  fields: AutoTagField[];
  tables: AutoTagTable[];
  formXObjects: AutoTagFormXObject[];
  warnings: AutoTagNotice[];
  /** Inputs a person must still supply (figure alternatives, a title, OCR). */
  pending: AutoTagPending[];
  /** Document language written to the catalog. */
  language: string;
  title: string | undefined;
  titleSource: TitleSource;
  bookmarksAdded: number;
  /** An existing structure tree was replaced. */
  replaced: boolean;
}

/** A run of page operators painting one thing (text operator, path, image, form, shading). */
export interface Atom {
  readonly kind: AtomKind;
  /** First and last operator index, inclusive. */
  readonly start: number;
  readonly end: number;
  /** Painted area in user space (text: union of glyph boxes; null when unknown). */
  bounds: Rect | null;
  /** Inside an artifact the file already marks; left as it is. */
  readonly inArtifact: boolean;
  /** Images: the XObject (for spotting a logo repeated on pages). */
  readonly image?: PdfStream;
  /** Forms: the resource name, and whether the form draws images. */
  readonly formName?: string;
  hasImage?: boolean;
  glyphs: number;
}

/** A page read for tagging: its operators, painted runs, glyphs and lines. */
export interface PageScan {
  readonly index: number;
  readonly page: PdfPage;
  readonly ops: ContentOp[];
  readonly atoms: Atom[];
  /** Glyphs; `items[i]` is the atom index of glyph i. */
  readonly store: GlyphStore;
  /** Per glyph: its text in the file differs from the logical text (shaped or visual order). */
  readonly shaped: Uint8Array;
  readonly lines: TextLine[];
  /** User space to the displayed page (top-left origin). */
  readonly view: Matrix;
  readonly width: number;
  readonly height: number;
  /** Operator indices of old BDC (with MCID) and their EMC, to drop. */
  readonly dropOps: Set<number>;
  /** A form XObject drawn on the page has MCIDs of its own. */
  readonly formMarkedContent: boolean;
  /** Thin horizontal and vertical rules, in view space. */
  readonly rules: Rule[];
}

export interface Rule {
  readonly horizontal: boolean;
  /** y of a horizontal rule, x of a vertical one. */
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

/** A structure element planned before anything is written. */
export interface PlannedElement {
  role: StructureType;
  lang?: string;
  alt?: string;
  actualText?: string;
  scope?: string;
  /** Children in reading order: elements, atoms (by index on the page) and annotations. */
  kids: PlannedKid[];
  /** Text in logical order, for languages, titles and bookmarks. */
  text: string;
  /** Top of the element on the displayed page, for bookmarks. */
  top?: number;
}

export type PlannedKid = PlannedElement | { atom: number } | { annotation: PdfRef; dict: PdfDict };

/** Every atom's owner: an element, an artifact (with its reason), or nothing (left unwrapped). */
export interface PagePlan {
  readonly scan: PageScan;
  readonly elements: PlannedElement[];
  readonly artifacts: Map<number, ArtifactReason>;
}
