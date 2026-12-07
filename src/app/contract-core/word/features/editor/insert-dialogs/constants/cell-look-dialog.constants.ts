import type { CellSide } from '../../../../engine/cell-borders';

/** The sides a cell border can be set on, with the key of their names. */
export const CELL_SIDE_CHOICES: { side: CellSide; key: string }[] = [
  { side: 'top', key: 'WORD_EDITOR_CELL_SIDE_TOP' },
  { side: 'bottom', key: 'WORD_EDITOR_CELL_SIDE_BOTTOM' },
  { side: 'left', key: 'WORD_EDITOR_CELL_SIDE_START' },
  { side: 'right', key: 'WORD_EDITOR_CELL_SIDE_END' },
  { side: 'tl2br', key: 'WORD_EDITOR_CELL_SIDE_DIAG_DOWN' },
  { side: 'tr2bl', key: 'WORD_EDITOR_CELL_SIDE_DIAG_UP' },
];

/** Line styles of a cell border (w:val), with the key of their names. */
export const CELL_LINE_CHOICES: { value: string; key: string }[] = [
  { value: 'single', key: 'WORD_EDITOR_CELL_LINE_SINGLE' },
  { value: 'double', key: 'WORD_EDITOR_CELL_LINE_DOUBLE' },
  { value: 'dashed', key: 'WORD_EDITOR_CELL_LINE_DASHED' },
  { value: 'dotted', key: 'WORD_EDITOR_CELL_LINE_DOTTED' },
  { value: 'none', key: 'WORD_EDITOR_CELL_LINE_NONE' },
];
