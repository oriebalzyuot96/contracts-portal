import type { Editor } from './editor';
import { paragraphText, walkParagraphs } from './model';
import { ensureBuiltin } from './style-builtins';
import { LATENT } from './styles';
import { make, withProp } from './xml';

/** Deepest heading level Word's outline knows (level 9), counted from 0. */
export const OUTLINE_DEEPEST = 8;
/** "Show level" value that shows every level and the body text. */
export const OUTLINE_ALL = OUTLINE_DEEPEST + 2;

/** One top-level block of the body as outline view lists it. */
export interface OutlineRow {
  /** The paragraph, or the first paragraph of the table. */
  pid: number;
  /** Index in the body. */
  index: number;
  /** Heading level from 0, or null for body text and tables. */
  level: number | null;
  /** Indent: the heading's level, or one deeper than the heading above for body text. */
  depth: number;
  text: string;
  table: boolean;
  /** A heading with anything under it, which can collapse. */
  parent: boolean;
}

/** The body as an outline: every top-level paragraph and table, with its level and indent. */
export function outlineRows(ed: Editor): OutlineRow[] {
  const rows: OutlineRow[] = [];
  let under = -1;
  ed.doc.body.forEach((b, index) => {
    if (b.type === 'p') {
      const level = ed.headingLevel(b);
      if (level !== null) under = level;
      rows.push({
        pid: b.id,
        index,
        level,
        depth: level ?? under + 1,
        text: paragraphText(b),
        table: false,
        parent: false,
      });
    } else if (b.type === 'tbl') {
      const first = walkParagraphs([b]).next().value;
      if (!first) return;
      rows.push({
        pid: first.id,
        index,
        level: null,
        depth: under + 1,
        text: paragraphText(first),
        table: true,
        parent: false,
      });
    }
  });
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    r.parent = r.level !== null && !!next && (next.level === null || next.level > r.level);
  });
  return rows;
}

/**
 * The rows that show: headings down to `upTo` levels (1 to 9; OUTLINE_ALL adds the body text), less
 * everything under a collapsed heading.
 */
export function shownRows(
  rows: readonly OutlineRow[],
  upTo: number,
  collapsed: ReadonlySet<number>
): OutlineRow[] {
  const out: OutlineRow[] = [];
  let folded: number | null = null;
  for (const r of rows) {
    if (r.level !== null && folded !== null && r.level <= folded) folded = null;
    const hidden =
      folded !== null || (upTo < OUTLINE_ALL && (r.level === null || r.level + 1 > upTo));
    if (!hidden) out.push(r);
    if (folded === null && r.level !== null && collapsed.has(r.pid)) folded = r.level;
  }
  return out;
}

function headingStyleId(ed: Editor, level: number): string | null {
  const name = new RegExp(`^heading\\s*${level + 1}$`, 'i');
  for (const [id, def] of ed.doc.styles.styles)
    if (def.type === 'paragraph' && name.test(def.name ?? id)) return id;
  const latent = `Heading${level + 1}`;
  if (!LATENT.some(([id]) => id === latent)) return null;
  return ed.doc.editDefs(d => ensureBuiltin(d.styles(), ed.doc.styles, latent));
}

/**
 * Makes paragraph `pid` a heading of `level` (0 is Heading 1), or body text with null, as one undo
 * step. A heading takes the document's heading style of that level; where there is none, the
 * paragraph keeps its style and carries the outline level itself. False when nothing changed.
 */
export function setOutlineLevel(ed: Editor, pid: number, level: number | null): boolean {
  const p = ed.para(pid);
  const next = level === null ? null : Math.min(OUTLINE_DEEPEST, Math.max(0, level));
  if (!p || ed.headingLevel(p) === next) return false;
  const styles = ed.doc.styles;
  ed.setSelection({ pid, off: 0 });
  ed.group(() => {
    if (next === null) {
      ed.applyPara(pPr => {
        const id = styles.paragraphStyleId(pPr) ?? '';
        const heading = /^heading\s*\d$/i.test(styles.styles.get(id)?.name ?? id);
        const plain = withProp(
          heading ? withProp(pPr, 'pPr', 'pStyle', null) : pPr,
          'pPr',
          'outlineLvl',
          null
        );
        const inherited = styles.para(plain).outlineLvl;
        return inherited !== undefined && inherited <= OUTLINE_DEEPEST
          ? withProp(plain, 'pPr', 'outlineLvl', make('outlineLvl', { val: '9' }))
          : plain;
      });
      return;
    }
    const style = headingStyleId(ed, next);
    ed.applyPara(pPr =>
      style
        ? withProp(
            withProp(pPr, 'pPr', 'outlineLvl', null),
            'pPr',
            'pStyle',
            make('pStyle', { val: style })
          )
        : withProp(pPr, 'pPr', 'outlineLvl', make('outlineLvl', { val: String(next) }))
    );
  });
  return true;
}

/**
 * Promote (-1) or demote (+1) paragraph `pid` one outline level. Body text promotes to the level of
 * the heading above it (Heading 1 at the top); the deepest heading demotes to body text.
 */
export function shiftOutlineLevel(ed: Editor, pid: number, by: -1 | 1): boolean {
  const p = ed.para(pid);
  if (!p) return false;
  const level = ed.headingLevel(p);
  if (level === null) {
    if (by > 0) return false;
    const above = outlineRows(ed).find(r => r.pid === pid)?.depth ?? 1;
    return setOutlineLevel(ed, pid, Math.max(0, above - 1));
  }
  if (by < 0) return level > 0 && setOutlineLevel(ed, pid, level - 1);
  return setOutlineLevel(ed, pid, level >= OUTLINE_DEEPEST ? null : level + 1);
}

/** Moves the body block at `index` past its neighbour above (-1) or below (1), as one undo step. */
export function moveBlock(ed: Editor, index: number, dir: -1 | 1): boolean {
  const body = ed.doc.body;
  const to = index + dir;
  if (index < 0 || to < 0 || index >= body.length || to >= body.length) return false;
  const next = [...body];
  [next[index], next[to]] = [next[to], next[index]];
  ed.group(() => ed.replaceBody(next));
  return true;
}
