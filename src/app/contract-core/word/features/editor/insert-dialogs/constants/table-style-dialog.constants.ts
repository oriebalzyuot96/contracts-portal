import type { TableLookOptions } from '../../../../engine/table-styles';

/** The table style options, with the key of their names. */
export const LOOK_CHOICES: { key: keyof TableLookOptions; label: string }[] = [
  { key: 'firstRow', label: 'WORD_EDITOR_TABLE_LOOK_HEADER' },
  { key: 'lastRow', label: 'WORD_EDITOR_TABLE_LOOK_TOTAL' },
  { key: 'firstColumn', label: 'WORD_EDITOR_TABLE_LOOK_FIRST_COLUMN' },
  { key: 'lastColumn', label: 'WORD_EDITOR_TABLE_LOOK_LAST_COLUMN' },
  { key: 'bandedRows', label: 'WORD_EDITOR_TABLE_LOOK_BANDED_ROWS' },
  { key: 'bandedColumns', label: 'WORD_EDITOR_TABLE_LOOK_BANDED_COLUMNS' },
];
