/**
 * Block (column) selection: a rectangle of text over several lines, kept beside the editor's single
 * selection as one range per line. The single-range selection stays the first range, so everything
 * that reads it keeps working; copy, delete, typing and formatting go through every range here.
 */
import type { Editor } from './editor';
import { type Pos, paragraphText } from './model';

export interface BlockRange {
  from: Pos;
  to: Pos;
}

const copyOf = (r: BlockRange): BlockRange => ({ from: { ...r.from }, to: { ...r.to } });

/** Makes the ranges the block, in document order; the first becomes the editor's own selection. An empty list clears the block. */
export function setBlock(ed: Editor, ranges: readonly BlockRange[]): void {
  if (!ranges.length) {
    ed.block = [];
    return;
  }
  ed.setSelection({ ...ranges[0].from }, { ...ranges[0].to });
  ed.block = ranges.map(copyOf);
}

/** The text of the block, one line per range. */
export function blockText(ed: Editor): string {
  return ed.block.map(r => paragraphText(ed.para(r.from.pid)).slice(r.from.off, r.to.off)).join('\n');
}

/** Runs `step` once with each range selected, last first so earlier offsets stay valid, as one undo step. */
export function eachBlockRange(ed: Editor, step: (range: BlockRange) => void): void {
  const ranges = ed.block.map(copyOf);
  ed.group(() => {
    for (const r of [...ranges].reverse()) {
      ed.setSelection({ ...r.from }, { ...r.to });
      step(r);
    }
  });
  setBlock(ed, ranges);
}

/** Puts a caret at the place each range's text ended up, given how many characters each one changed by. */
function carets(ed: Editor, ranges: readonly BlockRange[], len: (r: BlockRange) => number, kept: (r: BlockRange) => number): void {
  const shift = new Map<number, number>();
  const out: BlockRange[] = ranges.map(r => {
    const off = r.from.off + kept(r) + (shift.get(r.from.pid) ?? 0);
    shift.set(r.from.pid, (shift.get(r.from.pid) ?? 0) + len(r) - (r.to.off - r.from.off));
    return { from: { pid: r.from.pid, off }, to: { pid: r.from.pid, off } };
  });
  setBlock(ed, out);
}

/** Deletes the text of every range, leaving a caret where each was. */
export function deleteBlock(ed: Editor): void {
  const ranges = ed.block.map(copyOf);
  ed.group(() => {
    for (const r of [...ranges].reverse()) {
      if (r.to.off === r.from.off) continue;
      ed.setSelection({ ...r.from }, { ...r.to });
      ed.deleteSelection();
    }
  });
  carets(ed, ranges, () => 0, () => 0);
}

/** Types the text in place of every range, leaving a caret after it in each. */
export function typeInBlock(ed: Editor, text: string): void {
  const ranges = ed.block.map(copyOf);
  ed.group(() => {
    for (const r of [...ranges].reverse()) {
      ed.setSelection({ ...r.from }, { ...r.to });
      ed.insertText(text, '');
    }
  });
  carets(ed, ranges, () => text.length, () => text.length);
}

export type BlockGrow = 'left' | 'right' | 'up' | 'down';

const lengthOf = (ed: Editor, pid: number) => paragraphText(ed.para(pid)).length;

/**
 * Alt+Shift+Arrow: left and right move the right edge of every range (the left edge once the block is
 * a caret); down adds the next paragraph at the same columns, up takes the last range off, or adds the
 * paragraph above while only one is left. Starts a block at the caret when there is none.
 */
export function growBlock(ed: Editor, requested: BlockGrow): void {
  const focus = ed.sel.focus;
  const ranges = ed.block.length ? ed.block.map(copyOf) : [{ from: { ...focus }, to: { ...focus } }];
  // On screen Right is the text's start in a right-to-left paragraph, so the keys swap there.
  const rtl = !!ed.doc.styles.para(ed.para(ranges[0].from.pid).pPr).bidi;
  const dir: BlockGrow = rtl && requested === 'left' ? 'right' : rtl && requested === 'right' ? 'left' : requested;
  if (dir === 'left' || dir === 'right') {
    for (const r of ranges) {
      if (dir === 'right') r.to.off = Math.min(lengthOf(ed, r.to.pid), r.to.off + 1);
      else if (r.to.off > r.from.off) r.to.off -= 1;
      else r.from.off = Math.max(0, r.from.off - 1);
    }
  } else {
    const ids = ed.paragraphs().map(x => x.id);
    const column = ranges[0];
    const at = (pid: number): BlockRange => {
      const n = lengthOf(ed, pid);
      return { from: { pid, off: Math.min(n, column.from.off) }, to: { pid, off: Math.min(n, column.to.off) } };
    };
    if (dir === 'down') {
      const next = ids[ids.indexOf(ranges[ranges.length - 1].from.pid) + 1];
      if (next !== undefined) ranges.push(at(next));
    } else if (ranges.length > 1) ranges.pop();
    else {
      const prev = ids[ids.indexOf(ranges[0].from.pid) - 1];
      if (prev !== undefined) ranges.unshift(at(prev));
    }
  }
  setBlock(ed, ranges);
}

/**
 * Pastes at every range: one line of the text per range when it has as many lines as the block, the
 * whole text at each one otherwise. Carets follow the pasted text when it stays on one line; a
 * multi-line paste leaves the single caret after the last piece. One undo step.
 */
export function pasteInBlock(ed: Editor, text: string): void {
  const ranges = ed.block.map(copyOf);
  const clean = text.replace(/\r\n?/g, '\n');
  const lines = clean.replace(/\n$/, '').split('\n');
  const pieces = lines.length === ranges.length ? lines : ranges.map(() => clean);
  ed.group(() => {
    for (let i = ranges.length - 1; i >= 0; i--) {
      ed.setSelection({ ...ranges[i].from }, { ...ranges[i].to });
      ed.insertText(pieces[i], '');
    }
  });
  if (pieces.some(x => x.includes('\n'))) {
    ed.block = [];
    return;
  }
  const size = (r: BlockRange) => pieces[ranges.indexOf(r)].length;
  carets(ed, ranges, size, size);
}
