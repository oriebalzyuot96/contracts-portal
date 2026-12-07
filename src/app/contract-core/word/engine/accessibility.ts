/**
 * Word's Review > Check Accessibility: the rules a contract most often breaks, each with where it
 * happens so the panel can go there. Colour contrast follows WCAG 2.1 AA: 4.5:1 for body text and
 * 3:1 for large text (18 pt, or 14 pt bold).
 */
import type { Editor } from './editor';
import { isSignatureLine } from './insert-blocks';
import { Block, Inline, Paragraph, paragraphText, Table, Wrap } from './model';
import { isDeleted } from './revisions';
import { attr, child } from './xml';
import { A11yRule } from './accessibility.enum';

export { A11yRule };

export interface A11yIssue {
  rule: A11yRule;
  /** Paragraph to go to; null for the document as a whole. */
  pid: number | null;
  /** The picture or shape without alt text, by paragraph and inline index. */
  object?: { pid: number; index: number };
  tableId?: number;
  /** A short excerpt of the text concerned. */
  text: string;
  /** Contrast ratio found, for contrast issues. */
  ratio?: number;
  /** Heading levels (1-based) for a skipped level: from the one before to this one. */
  from?: number;
  to?: number;
}

const LINK_LIMIT = 40;
const VAGUE_LINK = /^(click here|here|read more|more|link|this link|اضغط هنا|هنا|اقرأ المزيد|المزيد|رابط)$/i;
const URL_TEXT = /^(https?:\/\/|www\.)\S+$/i;

const excerpt = (s: string) => {
  const t = s
    .replace(/[\t\n￼]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > 60 ? t.slice(0, 57) + '…' : t;
};

/** Relative luminance of a #RRGGBB colour (WCAG 2.1). */
function luminance(hex: string): number {
  const v = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}

export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const hex = (c: string | null | undefined): string | null => {
  if (!c) return null;
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  return m ? `#${m[1].toUpperCase()}` : null;
};

const cellFill = (tcPr: Element | null) => {
  const fill = attr(child(tcPr, 'shd'), 'fill');
  return fill && fill !== 'auto' ? hex(fill) : null;
};

const decorative = (i: Inline) =>
  (i.kind === 'image' || i.kind === 'anchor') &&
  i.run.getElementsByTagNameNS('*', 'decorative').length > 0;

function linkWrap(w: Wrap | null): Wrap | null {
  for (let x = w; x; x = x.parent) if (x.el.localName === 'hyperlink') return x;
  return null;
}

export function checkAccessibility(ed: Editor): A11yIssue[] {
  const doc = ed.doc;
  const out: A11yIssue[] = [];
  if (!doc.title.trim()) out.push({ rule: A11yRule.Title, pid: null, text: '' });
  const page = hex(doc.pageColor) ?? '#FFFFFF';
  let prevLevel: number | null = null;

  const paragraph = (p: Paragraph, fill: string | null) => {
    const text = paragraphText(p);
    const level = ed.headingLevel(p);
    if (level !== null) {
      if (!text.replace(/[\s￼]/g, ''))
        out.push({ rule: A11yRule.EmptyHeading, pid: p.id, text: '', to: level + 1 });
      else {
        if (prevLevel !== null && level > prevLevel + 1)
          out.push({
            rule: A11yRule.HeadingSkip,
            pid: p.id,
            text: excerpt(text),
            from: prevLevel + 1,
            to: level + 1,
          });
        prevLevel = level;
      }
    }
    p.inlines.forEach((i, index) => {
      if (
        (i.kind === 'image' || i.kind === 'anchor') &&
        !i.alt?.trim() &&
        !decorative(i) &&
        i.shape?.text == null
      ) {
        out.push({ rule: A11yRule.AltText, pid: p.id, object: { pid: p.id, index }, text: '' });
      }
    });
    const para = doc.styles.para(p.pPr);
    const base = hex(para.shade) ?? fill ?? page;
    let worst: { ratio: number; text: string } | null = null;
    for (const i of p.inlines) {
      if (i.kind !== 'text' || !i.text.trim() || isDeleted(i.wrap)) continue;
      const run = doc.styles.run(i.rPr, p.pPr);
      const fg = hex(run.color);
      if (!fg) continue;
      const ratio = contrastRatio(fg, hex(run.background) ?? base);
      const large = run.size >= 18 || (run.bold && run.size >= 14);
      if (ratio < (large ? 3 : 4.5) && (!worst || ratio < worst.ratio))
        worst = { ratio, text: i.text };
    }
    if (worst)
      out.push({
        rule: A11yRule.Contrast,
        pid: p.id,
        text: excerpt(worst.text),
        ratio: Math.round(worst.ratio * 100) / 100,
      });
    let link: Wrap | null = null;
    let shown = '';
    const flush = () => {
      if (link && shown.length > LINK_LIMIT && URL_TEXT.test(shown.trim()))
        out.push({ rule: A11yRule.RawLink, pid: p.id, text: excerpt(shown) });
      else if (link && VAGUE_LINK.test(shown.trim().replace(/[.:!]+$/, '')))
        out.push({ rule: A11yRule.VagueLink, pid: p.id, text: excerpt(shown) });
      shown = '';
    };
    for (const i of p.inlines) {
      const w = linkWrap(i.wrap);
      if (w !== link) {
        flush();
        link = w;
      }
      if (w && i.kind === 'text') shown += i.text;
    }
    flush();
  };

  const table = (t: Table, fill: string | null) => {
    if (t.rows.length > 1 && !isSignatureLine(t) && !child(t.rows[0].trPr, 'tblHeader')) {
      const first = t.rows[0].cells[0]?.blocks.find(b => b.type === 'p') as Paragraph | undefined;
      out.push({
        rule: A11yRule.TableHeader,
        pid: first?.id ?? null,
        tableId: t.id,
        text: first ? excerpt(paragraphText(first)) : '',
      });
    }
    for (const r of t.rows) for (const c of r.cells) blocks(c.blocks, cellFill(c.tcPr) ?? fill);
  };

  const blocks = (list: Block[], fill: string | null) => {
    for (const b of list) {
      if (b.type === 'p') paragraph(b, fill);
      else if (b.type === 'tbl') table(b, fill);
    }
  };
  blocks(doc.body, null);
  return out;
}
