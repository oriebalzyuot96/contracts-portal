/** A lone bar or capital I or small l in a right-to-left line is a speck read as a letter when its confidence is below this. */
export const STRAY_MARK_CONFIDENCE = 0.85;

/** The one-character words that are specks, not text. */
export const STRAY_MARK = /^[lI|]$/;
