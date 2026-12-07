import { TextAlign } from '../enums/text-align.enum';
import { TextDir } from '../enums/text-dir.enum';
import type { TextStyle } from '../models/text-edit-text-style.model';

/** Fonts offered for edited text: ones every device has, plus the app's own font. */
export const TEXT_FONTS = [
  { key: 'app', label: 'PDF_EDITOR_TEXT_FONT_APP', family: '' },
  { key: 'arial', label: 'Arial', family: 'Arial, Helvetica, sans-serif' },
  { key: 'times', label: 'Times New Roman', family: '"Times New Roman", Times, serif' },
  { key: 'georgia', label: 'Georgia', family: 'Georgia, serif' },
  { key: 'tahoma', label: 'Tahoma', family: 'Tahoma, Geneva, sans-serif' },
  { key: 'verdana', label: 'Verdana', family: 'Verdana, sans-serif' },
  { key: 'courier', label: 'Courier New', family: '"Courier New", Courier, monospace' },
] as const;

export const TEXT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72] as const;

export const LINE_HEIGHTS = [1, 1.15, 1.5, 2, 2.5] as const;

export const DEFAULT_TEXT_STYLE: TextStyle = {
  font: 'arial',
  size: 12,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  color: '#1a1a1a',
  highlight: null,
  align: TextAlign.Start,
  lineHeight: 1.15,
  letterSpacing: 0,
  dir: TextDir.Auto,
  indent: 0,
};
