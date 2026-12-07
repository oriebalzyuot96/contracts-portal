/** Word's counts of the document text: words, characters and paragraphs, tracked deletions left out. */
import { type Block, type Paragraph, inlineLength, walkParagraphs } from './model';
import { isDeleted } from './revisions';

export interface TextCounts {
  words: number;
  chars: number;
  charsNoSpaces: number;
  paragraphs: number;
}

/** Word's counts for one paragraph's text; direction marks are not counted. */
export function textCounts(t: string): TextCounts {
  const clean = t.replace(/[​-‏‪-‮⁦-⁩]/g, '');
  return {
    words: clean.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length,
    chars: codePoints(clean),
    charsNoSpaces: codePoints(clean.replace(/\s/g, '')),
    paragraphs: clean.trim() ? 1 : 0,
  };
}

/** Number of code points, as [...s].length counts them. */
function codePoints(s: string): number {
  let n = s.length;
  for (let i = 0; i < s.length - 1; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        n--;
        i++;
      }
    }
  }
  return n;
}

/** Visible text of [from, to) of a paragraph, without tracked deletions; tabs and breaks read as spaces. */
export function liveText(p: Paragraph, from: number, to: number): string {
  let off = 0;
  let out = '';
  for (const i of p.inlines) {
    const len = inlineLength(i);
    const a = Math.max(from, off);
    const b = Math.min(to, off + len);
    if (b > a && !isDeleted(i.wrap)) {
      if (i.kind === 'text') out += i.text.slice(a - off, b - off);
      else if (i.kind === 'tab' || i.kind === 'break') out += ' ';
      else if (i.kind === 'sym') out += i.display;
    }
    off += len;
  }
  return out;
}

/** The counts of the whole document body. */
export function docCounts(body: Block[]): TextCounts {
  const total: TextCounts = { words: 0, chars: 0, charsNoSpaces: 0, paragraphs: 0 };
  for (const p of walkParagraphs(body)) {
    const c = textCounts(liveText(p, 0, Infinity));
    total.words += c.words;
    total.chars += c.chars;
    total.charsNoSpaces += c.charsNoSpaces;
    total.paragraphs += c.paragraphs;
  }
  return total;
}
