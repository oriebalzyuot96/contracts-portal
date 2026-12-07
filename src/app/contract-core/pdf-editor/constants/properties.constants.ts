import { Formatting } from '@contract-core/pdf-shared/models/field.model';

export const MIN_FONT_SIZE = 6;

export const MAX_FONT_SIZE = 72;

/** The text style a field without formatting is drawn with. */
export const DEFAULT_TEXT_STYLE: Pick<
  Formatting,
  'fontFamily' | 'fontSize' | 'bold' | 'italic' | 'underline'
> = {
  fontFamily: 'Almarai',
  fontSize: 14,
  bold: false,
  italic: false,
  underline: false,
};
