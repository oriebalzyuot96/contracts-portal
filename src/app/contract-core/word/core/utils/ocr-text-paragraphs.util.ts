import { newParagraph, type Paragraph } from '../../engine/model';
import { strongDirection } from '../../engine/direction';
import { make, withProp } from '../../engine/xml';

/**
 * Plain paragraphs from (possibly edited) text: one per non-empty line, each marked right to left
 * when its first strong letter is Arabic or Hebrew. The text goes in as a text run, never as markup.
 */
export function textParagraphs(text: string): Paragraph[] {
  return text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .map(line => {
      const paragraph = newParagraph(strongDirection(line) === 'rtl' ? withProp(null, 'pPr', 'bidi', make('bidi')) : null);
      paragraph.inlines.push({ kind: 'text', text: line, rPr: null, wrap: null });
      return paragraph;
    });
}
