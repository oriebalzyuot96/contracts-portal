/** The most pages a PDF may have to be converted; a larger one is refused before any page is read. */
export const MAX_CONVERT_PAGES = 5000;

/**
 * pdf.js page sizes and text runs are read in these batch sizes during PDF→Word.
 * Tune from `/convert` ms on a 20+ page contract PDF; raise batch if memory allows.
 */
export const CONVERT_PDFJS_PAGE_BATCH = 16;
export const CONVERT_TEXT_PAGE_BATCH = 8;

/** Word's largest page side, 22 inches, in points; a PDF page larger than that is written at this size. */
export const MAX_WORD_PAGE_SIDE = 1584;

/** Word's smallest page side, 0.1 inch, in points. */
export const MIN_WORD_PAGE_SIDE = 7.2;
