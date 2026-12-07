import type { PartialImageMode } from '../enums/content-partial-image-mode.enum';
import type { ScrubTarget } from '../enums/content-scrub-target.enum';

export interface RedactOptions {
  /** Colour of the boxes drawn over the redacted areas, RGB 0..1; null draws none. Black by default. */
  fillColor?: readonly [number, number, number] | null;
  /** Remove annotations (and their form fields) that overlap a rectangle. True by default. */
  removeAnnotations?: boolean;
  /**
   * Remove the redacted text from everywhere else it may be stored: marked-content properties,
   * the structure tree, /Info, XMP, outlines, page labels, form fields, annotation contents and
   * embedded file names. True by default.
   */
  scrubMetadata?: boolean;
  /** More terms to remove from those places. */
  metadataTerms?: readonly string[];
  /** What to do with partly covered images; blank by default. */
  partialImages?: PartialImageMode;
  /**
   * Remove text only: images and paths under the rectangles stay as they are and are counted in
   * `graphicsUnder`, and a glyph goes only when its centre lies inside a rectangle, so a rectangle
   * fitted to one line leaves the lines above and below it whole.
   */
  textOnly?: boolean;
  /**
   * Turns a JPEG (the stream's DCT bytes, its width and height) into 8-bit RGB samples, width x
   * height x 3 bytes, or null when it cannot. With it a partly covered JPEG has only the covered
   * pixels blanked and is stored losslessly; without it the picture is removed whole.
   */
  decodeImage?: (jpeg: Uint8Array, width: number, height: number) => Uint8Array | null;
}

export interface RedactionReport {
  /** The removed text, one entry per line it came from. */
  readonly removedText: string[];
  glyphsRemoved: number;
  imagesRemoved: number;
  imagesBlanked: number;
  /** Partly covered images removed whole because their codec cannot be re-encoded here (DCT, JPX, ...). */
  readonly imagesRemovedUnsupported: string[];
  pathsRemoved: number;
  pathsClipped: number;
  formsRewritten: number;
  annotationsRemoved: number;
  /** With `textOnly`: images and painted paths under the rectangles, left in place. */
  graphicsUnder: number;
  /** How many entries were cleaned in each place outside the page content. */
  readonly scrubbed: Record<ScrubTarget, number>;
  /** What was cleaned, e.g. `Info/Title`, `Outline`, `EmbeddedFile`. */
  readonly scrubbedLocations: string[];
  readonly warnings: string[];
  /** Always true: save the document with a full save, or the original content stays in the file. */
  readonly requiresFullSave: true;
}
