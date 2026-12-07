/** How the pages reach the PDF. */
export enum PdfRenderMode {
  /** Text, lines and pictures drawn from the editor's layout: selectable, searchable, tagged. */
  Text = 'text',
  /** One picture of each page, as the browser draws it (the earlier export). */
  Image = 'image',
}

/**
 * A font file the app ships under assets/fonts/contract-studio (all OFL). Arimo, Tinos, Cousine,
 * Carlito and Caladea have the same glyph widths as Arial, Times New Roman, Courier New, Calibri
 * and Cambria, so a line set in the document's font keeps its breaks in the stand-in.
 */
export enum FontFace {
  AmiriRegular = 'Amiri-Regular',
  AmiriBold = 'Amiri-Bold',
  PlexArabicRegular = 'IBMPlexSansArabic-Regular',
  PlexArabicBold = 'IBMPlexSansArabic-Bold',
  ArimoRegular = 'Arimo-Regular',
  ArimoBold = 'Arimo-Bold',
  ArimoItalic = 'Arimo-Italic',
  ArimoBoldItalic = 'Arimo-BoldItalic',
  TinosRegular = 'Tinos-Regular',
  TinosBold = 'Tinos-Bold',
  TinosItalic = 'Tinos-Italic',
  TinosBoldItalic = 'Tinos-BoldItalic',
  CousineRegular = 'Cousine-Regular',
  CousineBold = 'Cousine-Bold',
  CousineItalic = 'Cousine-Italic',
  CousineBoldItalic = 'Cousine-BoldItalic',
  CarlitoRegular = 'Carlito-Regular',
  CarlitoBold = 'Carlito-Bold',
  CarlitoItalic = 'Carlito-Italic',
  CarlitoBoldItalic = 'Carlito-BoldItalic',
  CaladeaRegular = 'Caladea-Regular',
  CaladeaBold = 'Caladea-Bold',
  CaladeaItalic = 'Caladea-Italic',
  CaladeaBoldItalic = 'Caladea-BoldItalic',
}

/** The kind of design a document font has, which picks the bundled face that stands in for it. */
export enum FontClass {
  Serif = 'serif',
  Sans = 'sans',
  Mono = 'mono',
  /** Picture fonts (Symbol, Wingdings): their characters mean nothing in another font. */
  Symbol = 'symbol',
}

/** Why content was not drawn as text and vectors. */
export enum FallbackReason {
  /** No bundled font has a glyph for some characters on the page. */
  MissingGlyph = 'missing-glyph',
  /** The page uses a picture font (Wingdings, Symbol) for characters that are not bullets. */
  SymbolFont = 'symbol-font',
  /** The caller asked for the whole document as pictures. */
  Requested = 'requested',
  /** A picture could not be read or drawn; its place is left empty. */
  PictureUnavailable = 'picture-unavailable',
}

/** What happens to a page whose text a bundled font cannot draw. */
export enum MissingGlyphAction {
  /** Draw that page as a picture when the page copies are available, else as text with empty boxes. */
  RasterPage = 'raster-page',
  /** Keep the page as text; the characters show as the font's empty box. */
  Notdef = 'notdef',
}

/** Which story a line belongs to, which decides how it is tagged. */
export enum StoryKind {
  Body = 'body',
  /** Headers and footers: artifacts, not part of the reading order. */
  Running = 'running',
  Note = 'note',
  TextBox = 'text-box',
}

/** Conformance level an archival export claims (ISO 19005-2). */
export enum PdfaLevel {
  /** The pages look right. */
  B = 'B',
  /** B, and every character drawn maps to Unicode. */
  U = 'U',
}

/** How much detail pictures keep: the JPEG quality and the scale picture pages are drawn at. */
export enum ImageQuality {
  High = 'high',
  Standard = 'standard',
  Small = 'small',
}

/** What the export does with the document's comments. */
export enum PdfComments {
  None = 'none',
  /** One sticky note per comment on the page where it is anchored. */
  Annotations = 'annotations',
  /** The comments written in a column added beside each page. */
  Margin = 'margin',
}
