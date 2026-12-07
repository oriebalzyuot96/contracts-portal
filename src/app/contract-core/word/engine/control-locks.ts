import { controlWraps, deletable, editable, lockOf } from './content-controls';
import { inlineLength, Paragraph, Pos } from './model';
import { LockRefusal } from './control-locks.enum';
import { ControlLock } from './content-controls.enum';

export { LockRefusal };

interface Span {
  from: Pos;
  to: Pos;
  sdt: Element;
}

interface PositionOrder {
  paragraphs(): Paragraph[];
  para(id: number): Paragraph | undefined;
}

function lockedSpans(p: Paragraph): Span[] {
  const spans = new Map<Element, Span>();
  let off = 0;
  for (const inl of p.inlines) {
    const len = inlineLength(inl);
    if (len) {
      for (const w of controlWraps(inl.wrap)) {
        if (lockOf(w.el) === ControlLock.Unlocked) continue;
        const s = spans.get(w.el);
        if (s) s.to = { pid: p.id, off: off + len };
        else
          spans.set(w.el, {
            from: { pid: p.id, off },
            to: { pid: p.id, off: off + len },
            sdt: w.el,
          });
      }
    }
    off += len;
  }
  return [...spans.values()];
}

/**
 * Whether changing the text from `a` to `b` (ordered; equal for typing at a caret) breaks a
 * w:lock: typing inside or deleting any part of a content-locked control, or deleting the whole
 * of a delete-locked one. Typing at the very end of a control goes outside it.
 */
export function lockRefusal(ed: PositionOrder, a: Pos, b: Pos): LockRefusal | null {
  if (a.pid === b.pid) {
    const p = ed.para(a.pid);
    return p ? refusalIn(p, a.off, b.off, a.off === b.off) : null;
  }
  const list = ed.paragraphs();
  let first = -1;
  let last = -1;
  for (let i = 0; i < list.length; i++) {
    const id = list[i].id;
    if (first < 0 && id === a.pid) first = i;
    if (id === b.pid) {
      last = i;
      if (first >= 0) break;
    }
  }
  if (first < 0 || last < 0) return null;
  for (let i = first; i <= last; i++) {
    const from = i === first ? a.off : -Infinity;
    const to = i === last ? b.off : Infinity;
    const refusal = refusalIn(list[i], from, to, false);
    if (refusal) return refusal;
  }
  return null;
}

/** The refusal for the part of `p` from offset `a` to `b`; infinite offsets run past its edges. */
function refusalIn(p: Paragraph, a: number, b: number, typing: boolean): LockRefusal | null {
  for (const s of lockedSpans(p)) {
    const lock = lockOf(s.sdt);
    const from = s.from.off;
    const to = s.to.off;
    if (typing) {
      if (!editable(lock) && from < a && a < to) return LockRefusal.Edit;
      continue;
    }
    if (!(a < to && from < b)) continue;
    if (!editable(lock)) return LockRefusal.Edit;
    if (!deletable(lock) && a <= from && to <= b) return LockRefusal.Delete;
  }
  return null;
}
