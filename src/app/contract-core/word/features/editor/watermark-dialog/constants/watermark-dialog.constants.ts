/** The dropdown value that stands for Word's Auto size and scale. */
export const AUTO = 'auto';

export const WATERMARK_PRESETS = [
  'WORD_EDITOR_WATERMARK_DRAFT',
  'WORD_EDITOR_WATERMARK_CONFIDENTIAL',
  'WORD_EDITOR_WATERMARK_COPY',
  'WORD_EDITOR_WATERMARK_SAMPLE',
  'WORD_EDITOR_WATERMARK_ORIGINAL',
  'WORD_EDITOR_WATERMARK_DO_NOT_COPY',
  'WORD_EDITOR_WATERMARK_URGENT',
  'WORD_EDITOR_WATERMARK_PERSONAL',
  'WORD_EDITOR_WATERMARK_TOP_SECRET',
  'WORD_EDITOR_WATERMARK_PAID',
] as const;

/** Font sizes in points as Word lists them; null is Auto. */
export const WATERMARK_SIZES: readonly (number | null)[] = [null, 36, 40, 44, 48, 54, 60, 66, 72, 80, 90, 96, 105, 120, 144];

/** Picture scales as Word lists them; null is Auto. */
export const WATERMARK_SCALES: readonly (number | null)[] = [null, 0.5, 1, 1.5, 2, 5];

/** Watermark colours as Word writes them into the document (VML fillcolor). */
export const WATERMARK_SWATCHES = ['#C0C0C0', '#808080', '#FF5050', '#5B9BD5', '#70AD47', '#C55A11'] as const;
