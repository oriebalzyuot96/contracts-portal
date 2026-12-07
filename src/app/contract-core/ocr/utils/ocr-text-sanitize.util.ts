import { UNSAFE_TEXT } from '../constants/ocr-text-sanitize.constants';

/**
 * Recognised text is untrusted: it comes from whatever was in the picture. It is only ever used as
 * text (a text node, a Word text run, a PDF string), never as markup; this also removes the
 * invisible controls that can reorder or hide characters on screen.
 */
export function sanitizeOcrText(text: string): string {
  return text.replace(UNSAFE_TEXT, '').normalize('NFC');
}
