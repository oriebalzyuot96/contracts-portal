/**
 * Outline folding: headings whose content is hidden on the page. The state is not saved with the
 * document; layout reads it and skips the blocks after a folded heading, up to the next heading of
 * the same or a higher level.
 */
import type { Block, Paragraph } from './model';
import type { StyleSheet } from './styles';

/** Ids of the folded heading paragraphs (paragraph ids are never reused). */
export const foldedParagraphs = new Set<number>();

/** The outline level of a heading paragraph (0 for Heading 1), null for any other. */
export function headingLevelOf(styles: StyleSheet, p: Paragraph): number | null {
  const a = styles.para(p.pPr);
  if (a.outlineLvl !== undefined && a.outlineLvl < 9) return a.outlineLvl;
  const id = styles.paragraphStyleId(p.pPr) ?? '';
  const m = /^heading\s*(\d)$/i.exec(styles.styles.get(id)?.name ?? id);
  return m ? +m[1] - 1 : null;
}

/** The top-level blocks that folded headings hide, and the heading that hides each. */
export function hiddenByFolds(
  body: readonly Block[],
  levelOf: (p: Paragraph) => number | null,
  folded: ReadonlySet<number> = foldedParagraphs
): Map<Block, Paragraph> {
  const hidden = new Map<Block, Paragraph>();
  if (!folded.size) return hidden;
  let by: Paragraph | null = null;
  let foldLevel = 0;
  for (const b of body) {
    const level = b.type === 'p' ? levelOf(b) : null;
    if (by && level !== null && level <= foldLevel) by = null;
    if (by) {
      hidden.set(b, by);
      continue;
    }
    if (b.type === 'p' && level !== null && folded.has(b.id)) {
      by = b;
      foldLevel = level;
    }
  }
  return hidden;
}

/** Every heading of the body that has content under it, for folding them all. */
export function foldableHeadings(
  body: readonly Block[],
  levelOf: (p: Paragraph) => number | null
): Paragraph[] {
  const out: Paragraph[] = [];
  body.forEach((b, i) => {
    if (b.type !== 'p') return;
    const level = levelOf(b);
    if (level === null) return;
    const next = body[i + 1];
    const nextLevel = next?.type === 'p' ? levelOf(next) : null;
    if (next && (nextLevel === null || nextLevel > level)) out.push(b);
  });
  return out;
}
