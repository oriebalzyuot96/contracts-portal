import { TABLE_DESIGNS } from '../../../../engine/improve/improve.constants';
import { ImproveKind } from '../../../../engine/improve/improve.enum';
import { TABLE_STYLE_CHOICES } from '../../../../engine/table-styles';
import type { ImproveRow, ImproveTableDesign } from '../types/improve.types';

export const IMPROVE_ROWS: readonly ImproveRow[] = [
  { kind: ImproveKind.Rows, label: 'WORD_EDITOR_IMPROVE_ROWS', hint: 'WORD_EDITOR_IMPROVE_ROWS_HINT' },
  { kind: ImproveKind.Spacing, label: 'WORD_EDITOR_IMPROVE_SPACING', hint: 'WORD_EDITOR_IMPROVE_SPACING_HINT' },
  { kind: ImproveKind.Empty, label: 'WORD_EDITOR_IMPROVE_EMPTY', hint: 'WORD_EDITOR_IMPROVE_EMPTY_HINT' },
  { kind: ImproveKind.Spaces, label: 'WORD_EDITOR_IMPROVE_SPACES', hint: 'WORD_EDITOR_IMPROVE_SPACES_HINT' },
  { kind: ImproveKind.Fonts, label: 'WORD_EDITOR_IMPROVE_FONTS', hint: 'WORD_EDITOR_IMPROVE_FONTS_HINT' },
  { kind: ImproveKind.Tables, label: 'WORD_EDITOR_IMPROVE_TABLES', hint: 'WORD_EDITOR_IMPROVE_TABLES_HINT' },
];

/** The offered designs in gallery order, named as the table style gallery names them. */
export const IMPROVE_TABLE_DESIGNS: readonly ImproveTableDesign[] = TABLE_DESIGNS.flatMap(id => {
  const style = TABLE_STYLE_CHOICES.find(s => s.id === id);
  return style ? [{ id, label: style.key, head: style.head, band: style.band }] : [];
});

/** Rows and columns of a design's preview. */
export const PREVIEW_ROWS: readonly number[] = [0, 1, 2, 3];
export const PREVIEW_COLUMNS: readonly number[] = [0, 1, 2];
