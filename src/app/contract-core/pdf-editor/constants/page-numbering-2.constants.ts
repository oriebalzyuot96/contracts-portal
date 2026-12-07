import { PageLabelStyle } from '@contract-core/pdf-library/interactive';
import type { LabelRow } from '../types/page-numbering.types';

export const DEFAULT_LABEL_ROW: LabelRow = {
  id: 1,
  startPage: 1,
  style: PageLabelStyle.Decimal,
  prefix: '',
  start: 1,
};

/** The styles the dialog offers, in the order people reach for them. */
export const LABEL_STYLES: readonly PageLabelStyle[] = [
  PageLabelStyle.Decimal,
  PageLabelStyle.LowerRoman,
  PageLabelStyle.UpperRoman,
  PageLabelStyle.LowerLetters,
  PageLabelStyle.UpperLetters,
  PageLabelStyle.None,
];

export const LABEL_STYLE_KEYS: Readonly<Record<PageLabelStyle, string>> = {
  [PageLabelStyle.Decimal]: 'PDF_EDITOR_LABELS_STYLE_DECIMAL',
  [PageLabelStyle.LowerRoman]: 'PDF_EDITOR_LABELS_STYLE_LOWER_ROMAN',
  [PageLabelStyle.UpperRoman]: 'PDF_EDITOR_LABELS_STYLE_UPPER_ROMAN',
  [PageLabelStyle.LowerLetters]: 'PDF_EDITOR_LABELS_STYLE_LOWER_LETTERS',
  [PageLabelStyle.UpperLetters]: 'PDF_EDITOR_LABELS_STYLE_UPPER_LETTERS',
  [PageLabelStyle.None]: 'PDF_EDITOR_LABELS_STYLE_NONE',
};
