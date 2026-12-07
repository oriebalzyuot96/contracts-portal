/**
 * Picks every part of the story that is the same kind of thing as the one at the caret, as Word's
 * "Select Text with Similar Formatting" does, so one change of design reaches all of them: every
 * table, every heading, every bulleted or numbered item, or every paragraph that looks like this one.
 */
import type { Editor } from './editor';
import { inlineLength, Paragraph, paragraphLength, Range, walkParagraphs, walkTables } from './model';

export type SimilarKind = 'tables' | 'headings' | 'bullets' | 'numbers' | 'alike';

const whole = (p: Paragraph): Range => ({ anchor: { pid: p.id, off: 0 }, focus: { pid: p.id, off: paragraphLength(p) } });

/** What makes two paragraphs look alike: their style, alignment, list and the look of their first characters. */
function lookOf(ed: Editor, p: Paragraph): string {
  const styles = ed.doc.styles;
  const a = styles.para(p.pPr);
  const first = p.inlines.find(i => inlineLength(i) > 0 && i.kind === 'text');
  const r = styles.run(first?.rPr ?? null, p.pPr);
  const list = a.numId && a.numId !== '0' ? `${a.ilvl ?? 0}` : '';
  return [styles.paragraphStyleId(p.pPr), a.jc, list, r.font, r.fontCs, r.size, r.sizeCs, r.bold, r.italic, r.color].join('|');
}

function listFormat(ed: Editor, p: Paragraph): string | null {
  const a = ed.doc.styles.para(p.pPr);
  if (!a.numId || a.numId === '0') return null;
  return ed.doc.numbering.level(a.numId, a.ilvl ?? 0)?.numFmt ?? null;
}

const isHeading = (ed: Editor, p: Paragraph) => {
  const a = ed.doc.styles.para(p.pPr);
  if (a.outlineLvl !== undefined && a.outlineLvl < 9) return true;
  const id = ed.doc.styles.paragraphStyleId(p.pPr);
  return !!id && /^(heading|title|subtitle)/i.test(id);
};

/** The ranges of the story that are the same kind of thing as the caret's, each a whole table or paragraph, in story order. */
export function similarRanges(ed: Editor, kind: SimilarKind): Range[] {
  const blocks = ed.blocks;
  if (kind === 'tables') {
    const out: Range[] = [];
    for (const t of walkTables(blocks)) {
      const paras = [...walkParagraphs([t])];
      if (!paras.length) continue;
      const last = paras[paras.length - 1];
      out.push({ anchor: { pid: paras[0].id, off: 0 }, focus: { pid: last.id, off: paragraphLength(last) } });
    }
    return out;
  }
  const paras = ed.paragraphs().filter(p => paragraphLength(p) > 0);
  let keep: (p: Paragraph) => boolean;
  if (kind === 'headings') keep = p => isHeading(ed, p);
  else if (kind === 'bullets') keep = p => listFormat(ed, p) === 'bullet';
  else if (kind === 'numbers') keep = p => {
    const f = listFormat(ed, p);
    return !!f && f !== 'bullet' && f !== 'none';
  };
  else {
    const look = lookOf(ed, ed.currentPara());
    keep = p => lookOf(ed, p) === look;
  }
  return paras.filter(keep).map(whole);
}

/** Selects every range of the kind; edits made next reach all of them. Returns how many were selected. */
export function selectSimilar(ed: Editor, kind: SimilarKind): number {
  const ranges = similarRanges(ed, kind);
  ed.selectRanges(ranges);
  return ranges.length;
}
