/** From this many laid-out pages, background pagination and shell deferrals treat the doc as huge. */
export const HUGE_DOC_PAGES = 48;

/** Body size hint before page count is final — same deferrals as {@link HUGE_DOC_PAGES}. */
export const MEGA_DOC_PARAGRAPHS = 800;

/** First-open layout: paint at least this many pages before throttling idle resume. */
export const OPEN_LAYOUT_MIN_PAGES = 3;

/** Quiet gap before idle background layout resumes on huge docs. */
export const IDLE_LAYOUT_AFTER_MS = 120;

/** Latest an idle layout resume may run while the tab stays busy. */
export const IDLE_LAYOUT_TIMEOUT_MS = 2000;

/** Align session derived-sync deferral with huge-doc tier (was 40). */
export const LARGE_DOC_PAGES = HUGE_DOC_PAGES;

/** Soft cap for field layers kept mounted around the PDF viewport (desktop). */
export const PDF_MAX_LIVE_PAGES = 18;

/** Narrow viewport: keep fewer PDF field layers warm. */
export const PDF_MAX_LIVE_PAGES_SMALL = 8;

/** From this page count, the thumbnail rail virtualizes (all editors, not only approval). */
export const PDF_VIRTUAL_THUMBNAIL_PAGE_THRESHOLD = 200;

/** DOM pages painted per slice before yielding during PDF export prep. */
export const EXPORT_FLUSH_EVERY = 4;

/** PDF→Word: yield more often above this page count (complex / large files). */
export const CONVERT_YIELD_EVERY_HUGE = 1;

/** PDF→Word: yield mask for normal-sized documents (every 4 pages). */
export const CONVERT_YIELD_EVERY_NORMAL = 3;

/** `/convert` and similar tools: longer paint slices before yielding (faster, less UI ping). */
export const CONVERT_TOOL_SLICE_MS = 32;

/** Above this page count, whole-document OCR enables fast mode automatically. */
export const PDF_OCR_WHOLE_DOC_FAST_PAGES = HUGE_DOC_PAGES;

/** pdf-viewer field push retry when the PDF editor is still loading (normal). */
export const PDF_VIEWER_FIELD_PUSH_MS = 50;

/** Slower retry on large PDFs so the main thread can paint pages first. */
export const PDF_VIEWER_FIELD_PUSH_MS_HUGE = 120;

/** Above this page count, pdf.js canvas pixel budget is reduced (huge scroll docs). */
export const PDF_HUGE_CANVAS_PAGE_THRESHOLD = PDF_VIRTUAL_THUMBNAIL_PAGE_THRESHOLD;

/** Multiplier applied to viewer `maxCanvasPixels` when over {@link PDF_HUGE_CANVAS_PAGE_THRESHOLD}. */
export const PDF_HUGE_CANVAS_PIXEL_SCALE = 0.85;

/** Full-document search: shorter UI slices on very large PDFs (milliseconds). */
export const PDF_SEARCH_SLICE_MS_NORMAL = 12;
export const PDF_SEARCH_SLICE_MS_HUGE = 8;
export const PDF_SEARCH_HUGE_PAGE_THRESHOLD = 500;

/** Yield UI while writing many overlay items into the PDF on the main thread. */
export const PDF_OVERLAY_YIELD_EVERY = 6;

/** How many pdf.js page roots to register per animation frame when wiring IntersectionObserver. */
export const PDF_PAGE_OBSERVE_CHUNK = 80;