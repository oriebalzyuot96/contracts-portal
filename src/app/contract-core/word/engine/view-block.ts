/** The view side of block selection (Alt+drag): the rectangle under the pointer, its keys, copy and cut. */
import { type BlockGrow, type BlockRange, blockText, deleteBlock, growBlock, pasteInBlock, setBlock, typeInBlock } from './block-select';
import { lockRefusal } from './control-locks';
import { track } from './object-drag-dom';
import { systemClipboard } from './system-clipboard';
import type { EditorView } from './view';

const MARK = 'dx-block';
const shown = new WeakSet<EditorView>();

/** One range per drawn line the rectangle between two client points crosses, from the left to the right edge of the rectangle. */
export function blockBetween(
  view: EditorView,
  pages: HTMLElement,
  a: { x: number; y: number },
  b: { x: number; y: number }
): BlockRange[] {
  const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  const out: BlockRange[] = [];
  for (const line of pages.querySelectorAll<HTMLElement>('.dx-line[data-p]:not([data-story])')) {
    const r = line.getBoundingClientRect();
    if (!r.height || r.bottom < y0 || r.top > y1) continue;
    const pid = Number(line.dataset['p']);
    const p0 = view.positionAt(x0, r.top + r.height / 2);
    const p1 = view.positionAt(x1, r.top + r.height / 2);
    if (p0?.pid !== pid || p1?.pid !== pid) continue;
    out.push({ from: { pid, off: Math.min(p0.off, p1.off) }, to: { pid, off: Math.max(p0.off, p1.off) } });
  }
  return out;
}

export function showBlock(view: EditorView, ranges: readonly BlockRange[]): void {
  setBlock(view.editor, ranges);
  view.highlight(view.editor.block, MARK);
  shown.add(view);
  view.redrawSelection();
}

/**
 * Alt+Shift+Up or Down by drawn lines, so a wrapped paragraph's lines count one by one: the block's columns
 * are the carets' x of its first range, and the line above the first range or below the last joins, or the last
 * line leaves. False when nothing is drawn to measure, and the paragraphs are stepped through instead.
 */
function growDrawn(view: EditorView, dir: BlockGrow): boolean {
  const ed = view.editor;
  const pages = view.pagesHost;
  const first = ed.block[0];
  const last = ed.block[ed.block.length - 1];
  if (!pages || !first || !last) return false;
  const [a, b] = [view.caretClient(first.from), view.caretClient(first.to)];
  const tail = view.caretClient(last.from);
  const head = view.caretClient(first.from);
  if (!a || !b || !tail || !head) return false;
  const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const rows = ed.block.length;
  if (dir === 'up' && rows > 1) {
    const kept = ed.block.slice(0, -1);
    setBlock(ed, kept);
    return true;
  }
  const probe = dir === 'down' ? { x: x0, y: tail.top + tail.height + 2 } : { x: x0, y: head.top - 2 };
  const pos = view.positionAt(probe.x, probe.y);
  const there = pos && view.caretClient(pos);
  if (!pos || !there || (dir === 'down' ? there.top <= tail.top : there.top >= head.top)) return false;
  const lines = blockBetween(view, pages, { x: x0, y: Math.min(head.top, there.top) + 1 }, { x: x1, y: Math.max(tail.top, there.top) + 1 });
  if (!lines.length) return false;
  setBlock(ed, lines);
  return true;
}

/** Starts a block selection at an Alt+press; false when the press is not on text. */
export function startBlock(view: EditorView, pages: HTMLElement, e: PointerEvent): boolean {
  const from = { x: e.clientX, y: e.clientY };
  if (!view.positionAt(from.x, from.y)) return false;
  e.preventDefault();
  const move = (ev: PointerEvent) => showBlock(view, blockBetween(view, pages, from, { x: ev.clientX, y: ev.clientY }));
  track(move, move);
  return true;
}

/** Takes the block marks off once the block is gone. */
export function clearBlockMarks(view: EditorView): void {
  if (!shown.delete(view)) return;
  view.highlight([], MARK);
}

const GROW: Record<string, BlockGrow | undefined> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

const locked = (view: EditorView) => view.editor.block.some(r => lockRefusal(view.editor, r.from, r.to));

/** Keys while a block is selected: typing and deleting go through every line, Escape drops the block. True when handled. */
export function blockKey(view: EditorView, e: KeyboardEvent): boolean {
  const ed = view.editor;
  const grow = GROW[e.key];
  const vertical = grow === 'up' || grow === 'down';
  if (grow && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (ed.block.length || !vertical)) {
    if (vertical ? !growDrawn(view, grow) : true) growBlock(ed, grow);
    showBlock(view, ed.block);
    return true;
  }
  if (!ed.block.length || e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key === 'Escape') {
    ed.setSelection({ ...ed.sel.focus });
    return true;
  }
  const del = e.key === 'Backspace' || e.key === 'Delete';
  if (!del && e.key.length !== 1) return false;
  if (!view.editable || locked(view)) return true;
  if (del) deleteBlock(ed);
  else typeInBlock(ed, e.key);
  showBlock(view, ed.block);
  return true;
}

/** Copy or cut of a block selection of several lines: its lines as text. True when it was one. */
export function blockCopy(view: EditorView, e: ClipboardEvent | null, cut: boolean): boolean {
  const ed = view.editor;
  if (ed.block.length < 2) return false;
  const text = blockText(ed);
  if (e) e.clipboardData?.setData('text/plain', text);
  else void systemClipboard.write(text);
  if (cut && view.editable && !locked(view)) {
    deleteBlock(ed);
    showBlock(view, ed.block);
  }
  return true;
}

/** Paste while a block of several lines is selected: true when the text went to every line. */
export function blockPaste(view: EditorView, text: string | null | undefined): boolean {
  const ed = view.editor;
  if (!text || ed.block.length < 2) return false;
  if (!view.editable || locked(view)) return true;
  pasteInBlock(ed, text);
  if (ed.block.length) showBlock(view, ed.block);
  return true;
}
