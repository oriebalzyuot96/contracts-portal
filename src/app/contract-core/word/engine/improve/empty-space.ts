import { Block, Inline, inlineLength, Paragraph, paragraphText, Wrap } from '../model';
import { attr, child, W_NS } from '../xml';
import { EMPTY_KEPT_PROPS, LEADING_SPACES, ONLY_SPACES, PLACEHOLDER_SPANS, PLAIN_WRAPS, SPACE_RUNS, TRAILING_SPACES } from './improve.constants';
import type { SpaceFindings, SpaceRun, TouchParagraph } from './improve.types';

/** begin, separate or end of a complex field mark; null for anything else. */
function fieldMark(inl: Inline): string | null {
  if (inl.kind !== 'hidden') return null;
  const el = inl.el.localName === 'fldChar' ? inl.el : inl.el.getElementsByTagNameNS(W_NS, 'fldChar')[0];
  return el ? attr(el, 'fldCharType') : null;
}

function plainWrap(wrap: Wrap | null): boolean {
  for (let w = wrap; w; w = w.parent) if (!PLAIN_WRAPS.includes(w.el.localName)) return false;
  return true;
}

function isEmpty(p: Paragraph): boolean {
  if (p.wrap || EMPTY_KEPT_PROPS.some(name => child(p.pPr, name))) return false;
  const mark = child(p.pPr, 'rPr');
  if (child(mark, 'ins') || child(mark, 'del')) return false;
  return p.inlines.every(x => x.kind === 'text' && ONLY_SPACES.test(x.text));
}

/**
 * Runs of two or more empty paragraphs, and runs of two or more spaces between the words of a
 * paragraph: the spaces a paragraph starts or ends with are its indent and are left alone. Text in
 * fields, content controls, tracked insertions and placeholders is not looked at, and a paragraph
 * counts as empty only when it holds nothing but spaces and has no job of its own (section end,
 * list number, border, page break).
 */
export function findEmptySpace(blocks: Block[]): SpaceFindings {
  const found: SpaceFindings = { emptyRuns: [], spaceRuns: [] };
  // Fields can span paragraphs, so the depth carries through the walk.
  const state = { fieldDepth: 0 };
  scan(blocks, state, found);
  return found;
}

function scan(list: Block[], state: { fieldDepth: number }, found: SpaceFindings): void {
  let run: Paragraph[] = [];
  const flush = () => {
    if (run.length > 1) found.emptyRuns.push({ list, kept: run[0], extra: run.slice(1) });
    run = [];
  };
  for (const b of list) {
    if (b.type === 'p') {
      const inField = state.fieldDepth > 0;
      spacesIn(b, state, found.spaceRuns);
      if (!inField && isEmpty(b)) {
        run.push(b);
        continue;
      }
    } else if (b.type === 'tbl') for (const row of b.rows) for (const cell of row.cells) scan(cell.blocks, state, found);
    flush();
  }
  flush();
}

function spacesIn(p: Paragraph, state: { fieldDepth: number }, out: SpaceRun[]): void {
  let kept: [number, number][] | null = null;
  let inner: [number, number] | null = null;
  let off = 0;
  for (const inl of p.inlines) {
    const mark = fieldMark(inl);
    if (mark === 'begin') state.fieldDepth++;
    else if (mark === 'end') state.fieldDepth = Math.max(0, state.fieldDepth - 1);
    if (inl.kind === 'text' && !state.fieldDepth && plainWrap(inl.wrap)) {
      for (const m of inl.text.matchAll(SPACE_RUNS)) {
        const text = paragraphText(p);
        kept ??= [...text.matchAll(PLACEHOLDER_SPANS)].map(h => [h.index, h.index + h[0].length]);
        inner ??= [LEADING_SPACES.exec(text)![0].length, text.length - TRAILING_SPACES.exec(text)![0].length];
        const from = off + m.index;
        const to = from + m[0].length;
        if (from < inner[0] || to > inner[1]) continue;
        if (!kept.some(([a, b]) => from < b && to > a)) out.push({ para: p, inline: inl, at: m.index, length: m[0].length });
      }
    }
    off += inlineLength(inl);
  }
}

/** Leaves one paragraph of each empty run and one space of each run of spaces. Returns how many places changed. */
export function tidyEmptySpace(found: SpaceFindings, touch: TouchParagraph): number {
  let n = 0;
  // Later runs of an inline first, so the earlier offsets still hold.
  for (const s of [...found.spaceRuns].reverse()) {
    s.inline.text = s.inline.text.slice(0, s.at) + ' ' + s.inline.text.slice(s.at + s.length);
    touch(s.para);
    n++;
  }
  for (const { list, kept, extra } of found.emptyRuns) {
    const gone = new Set<Block>(extra);
    let w = 0;
    for (const b of list) if (!gone.has(b)) list[w++] = b;
    n += list.length - w;
    list.length = w;
    touch(kept);
  }
  return n;
}
