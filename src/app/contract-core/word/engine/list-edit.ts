import type { Editor } from './editor';
import { bumpRev, Paragraph, setPPr } from './model';
import {
  abstractIdOf,
  addInstance,
  addList,
  linkStyles,
  ListSpec,
  readList,
  sameList,
} from './list-defs';
import { ensureBuiltin } from './style-builtins';
import { make, withProp } from './xml';

export { listSpec } from './list-defs';

/**
 * List commands on the text, like Word's bullet, numbering and multilevel list galleries and the
 * Restart / Continue / Set Numbering Value commands. Each is one undo step that covers the text
 * and numbering.xml (and styles.xml for levels linked to heading styles).
 */

function numPr(numId: string, ilvl: number): Element {
  const el = make('numPr');
  el.appendChild(make('ilvl', { val: String(ilvl) }));
  el.appendChild(make('numId', { val: numId }));
  return el;
}

function setList(p: Paragraph, numId: string, ilvl: number) {
  setPPr(p, withProp(p.pPr, 'pPr', 'numPr', numPr(numId, ilvl)));
  bumpRev(p);
}

/** The list and level a paragraph is in, through direct formatting or its style. */
export function listOf(ed: Editor, p: Paragraph): { numId: string; ilvl: number } | null {
  const a = ed.doc.styles.para(p.pPr);
  return a.numId && a.numId !== '0' ? { numId: a.numId, ilvl: a.ilvl ?? 0 } : null;
}

function selection(ed: Editor): { list: Paragraph[]; from: number; to: number } {
  const [a, b] = ed.ordered();
  const list = ed.paragraphs();
  return {
    list,
    from: list.findIndex(p => p.id === a.pid),
    to: list.findIndex(p => p.id === b.pid),
  };
}

/**
 * Applies a list definition to the selected paragraphs, keeping each one's level. The list just
 * before the selection is continued when it has the same definition; otherwise a new one starts.
 * Levels linked to styles give the paragraphs those styles, as Word does.
 */
export function applyList(ed: Editor, spec: ListSpec, shared?: string): string {
  let joined = '';
  // Several selected ranges become one list.
  if (ed.acrossTargets(() => (joined = applyList(ed, spec, joined || undefined)))) return joined;
  const doc = ed.doc;
  const { list, from, to } = selection(ed);
  let numId = '';
  ed.group(() => {
    const before = from > 0 ? listOf(ed, list[from - 1]) : null;
    const prior = before ? readList(doc.defs.numbering, before.numId) : null;
    if (shared) numId = shared;
    else if (before && prior && sameList(prior, spec)) numId = before.numId;
    else {
      numId = doc.editDefs(d => {
        const linked = {
          ...spec,
          levels: spec.levels.map(l =>
            l.style ? { ...l, style: ensureBuiltin(d.styles(), doc.styles, l.style) } : l
          ),
        };
        const id = addList(d.numbering(), linked);
        if (linked.levels.some(l => l.style)) linkStyles(d.styles(), id, linked);
        return id;
      });
    }
    for (let i = from; i <= to; i++) {
      const p = list[i];
      const ilvl = listOf(ed, p)?.ilvl ?? 0;
      const style = doc.numbering.level(numId, ilvl)?.pStyle;
      if (style) {
        p.pPr = withProp(
          withProp(p.pPr, 'pPr', 'numPr', null),
          'pPr',
          'pStyle',
          make('pStyle', { val: style })
        );
        bumpRev(p);
      } else setList(p, numId, ilvl);
    }
  });
  return numId;
}

/** Moves the paragraph at the caret, and the later items of its list, to another list instance. */
function moveFrom(ed: Editor, p: Paragraph, oldId: string, newId: string) {
  const list = ed.paragraphs();
  for (let i = list.indexOf(p); i < list.length; i++) {
    const at = listOf(ed, list[i]);
    if (at?.numId === oldId) setList(list[i], newId, at.ilvl);
  }
}

/**
 * Restart Numbering / Set Numbering Value: a new instance of the same definition whose level
 * starts at `value` (the level's own start when null), from the caret's item to the list's end.
 */
export function restartList(ed: Editor, value: number | null): boolean {
  const p = ed.currentPara();
  const at = listOf(ed, p);
  const abstractId = at ? abstractIdOf(ed.doc.defs.numbering, at.numId) : null;
  if (!at || !abstractId) return false;
  const start = value ?? ed.doc.numbering.level(at.numId, at.ilvl)?.start ?? 1;
  ed.group(() => {
    const id = ed.doc.editDefs(d =>
      addInstance(d.numbering(), abstractId, { ilvl: at.ilvl, value: start })
    );
    moveFrom(ed, p, at.numId, id);
  });
  return true;
}

/**
 * Continue Numbering: the caret's item and the rest of its list join the nearest earlier list of
 * the same kind (bullets with bullets, numbers with numbers), so the numbers carry on.
 */
export function continueList(ed: Editor): boolean {
  const p = ed.currentPara();
  const at = listOf(ed, p);
  if (!at) return false;
  const numbering = ed.doc.numbering;
  const bullet = numbering.level(at.numId, at.ilvl)?.numFmt === 'bullet';
  const abstractId = numbering.abstractOf(at.numId);
  const list = ed.paragraphs();
  let target: string | null = null;
  for (let i = list.indexOf(p) - 1; i >= 0 && !target; i--) {
    const prev = listOf(ed, list[i]);
    if (!prev || prev.numId === at.numId) continue;
    const same = numbering.abstractOf(prev.numId) === abstractId;
    if (same || (numbering.level(prev.numId, at.ilvl)?.numFmt === 'bullet') === bullet)
      target = prev.numId;
  }
  if (!target) return false;
  const into = target;
  ed.group(() => moveFrom(ed, p, at.numId, into));
  return true;
}

/** The definition of the list at the caret, to start "Define New" from. */
export function listAtCaret(ed: Editor): ListSpec | null {
  const at = listOf(ed, ed.currentPara());
  return at ? readList(ed.doc.defs.numbering, at.numId) : null;
}
