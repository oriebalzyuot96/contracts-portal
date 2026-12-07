/** Pixels in a centimetre at 96 dpi. */
export const PX_PER_CM = 96 / 2.54;

/** Outline patterns of the dialog, by DrawingML preset, with the key of their names. */
export const DASH_CHOICES: { value: string; key: string }[] = [
  { value: 'solid', key: 'WORD_EDITOR_SHAPE_DASH_SOLID' },
  { value: 'dash', key: 'WORD_EDITOR_SHAPE_DASH_DASH' },
  { value: 'sysDot', key: 'WORD_EDITOR_SHAPE_DASH_DOT' },
  { value: 'dashDot', key: 'WORD_EDITOR_SHAPE_DASH_DASHDOT' },
];

/** Arrowheads of the dialog, by DrawingML type, with the key of their names. */
export const ARROW_CHOICES: { value: string; key: string }[] = [
  { value: 'none', key: 'WORD_EDITOR_SHAPE_ARROW_NONE' },
  { value: 'triangle', key: 'WORD_EDITOR_SHAPE_ARROW_TRIANGLE' },
  { value: 'stealth', key: 'WORD_EDITOR_SHAPE_ARROW_STEALTH' },
  { value: 'arrow', key: 'WORD_EDITOR_SHAPE_ARROW_OPEN' },
  { value: 'oval', key: 'WORD_EDITOR_SHAPE_ARROW_OVAL' },
];

export const FILL_KIND_CHOICES: { value: string; key: string }[] = [
  { value: 'solid', key: 'WORD_EDITOR_SHAPE_FILL_SOLID' },
  { value: 'gradient', key: 'WORD_EDITOR_SHAPE_FILL_GRADIENT' },
  { value: 'pattern', key: 'WORD_EDITOR_SHAPE_FILL_PATTERN' },
];

/** Patterns of the dialog, by DrawingML preset, with the key of their names. */
export const PATTERN_CHOICES: { value: string; key: string }[] = [
  { value: 'pct10', key: 'WORD_EDITOR_SHAPE_PATTERN_PCT10' },
  { value: 'pct25', key: 'WORD_EDITOR_SHAPE_PATTERN_PCT25' },
  { value: 'pct50', key: 'WORD_EDITOR_SHAPE_PATTERN_PCT50' },
  { value: 'horz', key: 'WORD_EDITOR_SHAPE_PATTERN_HORZ' },
  { value: 'vert', key: 'WORD_EDITOR_SHAPE_PATTERN_VERT' },
  { value: 'ltUpDiag', key: 'WORD_EDITOR_SHAPE_PATTERN_LTUPDIAG' },
  { value: 'ltDnDiag', key: 'WORD_EDITOR_SHAPE_PATTERN_LTDNDIAG' },
  { value: 'cross', key: 'WORD_EDITOR_SHAPE_PATTERN_CROSS' },
  { value: 'diagCross', key: 'WORD_EDITOR_SHAPE_PATTERN_DIAGCROSS' },
  { value: 'smGrid', key: 'WORD_EDITOR_SHAPE_PATTERN_SMGRID' },
  { value: 'dotGrid', key: 'WORD_EDITOR_SHAPE_PATTERN_DOTGRID' },
  { value: 'smCheck', key: 'WORD_EDITOR_SHAPE_PATTERN_SMCHECK' },
];
