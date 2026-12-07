import { DocxDocument } from './document';
import type { Editor } from './editor';
import {
  Block,
  inlineLength,
  bumpRev,
  Paragraph,
  paragraphLength,
  Table,
  walkParagraphs,
} from './model';
import { createStyle, deleteStyle, mergeIntoStyle, StyleSpec, writeStyle } from './style-defs';
import { ensureBuiltin } from './style-builtins';
import { LATENT } from './styles';
import { attr, child, kids, make, withProp } from './xml';

/**
 * Style commands on the text, like Word's Styles pane: apply, create from the formatting, modify,
 * delete, update a style to match the selection, and show or clear direct formatting. Each is one
 * undo step that covers the text and styles.xml together.
 */

/** Paragraph properties that are not formatting: the style, list, section and change marks stay. */
const PARA_KEEP = ['pStyle', 'numPr', 'sectPr', 'rPr', 'pPrChange', 'framePr', 'cnfStyle', 'divId'];
/** Run properties that describe the text rather than format it, kept by Clear Formatting. */
const RUN_KEEP = ['rStyle', 'rtl', 'cs', 'lang', 'rPrChange', 'ins', 'del', 'moveFrom', 'moveTo'];
/** Paragraph direction is kept too, so Arabic paragraphs stay right to left. */
/** Paragraph direction survives Clear Formatting and Clear All. */
export const DIRECTION = ['bidi'];

const strip = (el: Element | null, keep: (name: string) => boolean): Element | null => {
  if (!el) return null;
  const copy = el.cloneNode(true) as Element;
  for (const c of kids(copy)) if (!keep(c.localName)) copy.removeChild(c);
  return copy.children.length || copy.attributes.length ? copy : null;
};

/** Every story of the document with a function that marks it changed for saving. */
function stories(doc: DocxDocument): { blocks: Block[]; mark: () => void }[] {
  const out: { blocks: Block[]; mark: () => void }[] = [
    { blocks: doc.body, mark: () => undefined },
  ];
  for (const part of doc.headers.values())
    out.push({ blocks: part.blocks, mark: () => (part.dirty = true) });
  for (const key of doc.notes.keys())
    out.push({ blocks: doc.notes.get(key)!.blocks, mark: () => doc.markNote(key) });
  const boxes = (blocks: Block[]) => {
    for (const p of walkParagraphs(blocks)) {
      for (const i of p.inlines) {
        if ((i.kind === 'image' || i.kind === 'anchor') && i.shape?.blocks) {
          const shape = i.shape;
          out.push({ blocks: shape.blocks!, mark: () => (shape.dirty = true) });
          boxes(shape.blocks!);
        }
      }
    }
  };
  for (const s of [...out]) boxes(s.blocks);
  return out;
}

function tables(blocks: Block[], out: Table[] = []): Table[] {
  for (const b of blocks) {
    if (b.type !== 'tbl') continue;
    out.push(b);
    for (const r of b.rows) for (const c of r.cells) tables(c.blocks, out);
  }
  return out;
}

/** Paragraphs of the selection, in order. */
function selected(ed: Editor): Paragraph[] {
  const [a, b] = ed.ordered();
  const list = ed.paragraphs();
  return list.slice(
    list.findIndex(p => p.id === a.pid),
    list.findIndex(p => p.id === b.pid) + 1
  );
}

/** Applies a style by its kind; a missing built-in is added first. Returns false for a table style outside a table. */
export function applyStyle(ed: Editor, id: string): boolean {
  const doc = ed.doc;
  let def = doc.styles.styles.get(id);
  if (!def && LATENT.some(([l]) => l === id)) {
    ed.group(() => {
      const real = doc.editDefs(d => ensureBuiltin(d.styles(), doc.styles, id));
      ed.setParagraphStyle(real);
    });
    return true;
  }
  if (!def) return false;
  if (def.type === 'table') {
    const cell = ed.cellAt();
    if (!cell) return false;
    ed.group(() => {
      cell.table.tblPr = withProp(
        cell.table.tblPr,
        'tblPr',
        'tblStyle',
        make('tblStyle', { val: id })
      );
      for (const p of walkParagraphs([cell.table])) bumpRev(p);
    });
    return true;
  }
  // A linked style on part of one paragraph applies its character half, as in Word.
  const [a, b] = ed.ordered();
  const partial =
    !ed.collapsed &&
    (a.pid !== b.pid ? false : a.off > 0 || b.off < paragraphLength(ed.para(a.pid)));
  if (
    def.type === 'paragraph' &&
    def.link &&
    partial &&
    doc.styles.styles.get(def.link)?.type === 'character'
  )
    def = doc.styles.styles.get(def.link)!;
  if (def.type === 'character') ed.setRunValue('rStyle', { val: def.id });
  else ed.setParagraphStyle(def.id);
  return true;
}

/** "New Style from Formatting": adds the style and applies it to the selection. Returns the new id. */
export function newStyle(ed: Editor, spec: StyleSpec, apply = true): string {
  let id = '';
  ed.group(() => {
    id = ed.doc.editDefs(d => createStyle(d.styles(), ed.doc.styles, spec));
    if (apply) applyStyle(ed, id);
  });
  return id;
}

export function modifyStyle(ed: Editor, id: string, spec: StyleSpec) {
  ed.group(() => ed.doc.editDefs(d => writeStyle(d.styles(), ed.doc.styles, id, spec)));
}

/**
 * Deletes a style. Paragraphs that used it return to the default paragraph style, text loses the
 * character style and tables the table style; list levels linked to it are unlinked.
 */
export function removeStyle(ed: Editor, id: string) {
  const doc = ed.doc;
  ed.group(() => {
    const removed = doc.editDefs(d => {
      const gone = deleteStyle(d.styles(), id);
      if (hasLinkedLevel(doc, gone)) {
        for (const lvl of Array.from(
          d.numbering().getElementsByTagNameNS(d.numbering().documentElement.namespaceURI, 'lvl')
        )) {
          if (gone.includes(attr(child(lvl, 'pStyle'), 'val') ?? ''))
            child(lvl, 'pStyle')!.remove();
        }
      }
      return gone;
    });
    for (const story of stories(doc)) {
      let touched = false;
      for (const p of walkParagraphs(story.blocks)) {
        let changed = false;
        if (removed.includes(attr(child(p.pPr, 'pStyle'), 'val') ?? '')) {
          p.pPr = withProp(p.pPr, 'pPr', 'pStyle', null);
          changed = true;
        }
        for (const i of p.inlines) {
          if (removed.includes(attr(child(i.rPr, 'rStyle'), 'val') ?? '')) {
            i.rPr = withProp(i.rPr, 'rPr', 'rStyle', null);
            changed = true;
          }
        }
        if (changed) bumpRev(p);
        touched ||= changed;
      }
      for (const t of tables(story.blocks)) {
        if (!removed.includes(attr(child(t.tblPr, 'tblStyle'), 'val') ?? '')) continue;
        t.tblPr = withProp(t.tblPr, 'tblPr', 'tblStyle', null);
        for (const p of walkParagraphs([t])) bumpRev(p);
        touched = true;
      }
      if (touched) story.mark();
    }
  });
}

function hasLinkedLevel(doc: DocxDocument, ids: string[]): boolean {
  const root = doc.defs.numbering?.documentElement;
  if (!root) return false;
  return Array.from(root.getElementsByTagNameNS(root.namespaceURI, 'pStyle')).some(e =>
    ids.includes(attr(e, 'val') ?? '')
  );
}

/**
 * "Update Style to Match Selection": the direct formatting of the paragraph and of the text at
 * the caret moves into the style, and leaves the selected paragraphs that use the style.
 */
export function updateToMatch(ed: Editor, id: string) {
  const doc = ed.doc;
  const def = doc.styles.styles.get(id);
  if (!def) return;
  const at = ed.formatAt();
  const paraProps =
    def.type === 'character' ? [] : kids(at.pPr).filter(c => !PARA_KEEP.includes(c.localName));
  const runProps = kids(at.rPr).filter(c => !RUN_KEEP.includes(c.localName));
  const moved = (list: Element[]) => (n: string) => !list.some(c => c.localName === n);
  const isChar = def.type === 'character';
  ed.group(() => {
    doc.editDefs(d => mergeIntoStyle(d.styles(), id, paraProps, runProps));
    for (const p of selected(ed)) {
      if (!isChar && doc.styles.paragraphStyleId(p.pPr) !== id) continue;
      if (!isChar) p.pPr = strip(p.pPr, moved(paraProps));
      for (const i of p.inlines) {
        if (inlineLength(i) && (!isChar || attr(child(i.rPr, 'rStyle'), 'val') === id))
          i.rPr = strip(i.rPr, moved(runProps));
      }
      if (!isChar)
        p.pPr = withProp(p.pPr, 'pPr', 'rPr', strip(child(p.pPr, 'rPr'), moved(runProps)));
      bumpRev(p);
    }
  });
}

/**
 * Clear Formatting: removes direct run and paragraph formatting from the selection (the whole
 * paragraph at a caret). `all` also removes the paragraph and character styles (Word's "Clear All").
 */
/**
 * Clears direct formatting from the selection (the whole paragraph at a caret). `parts` limits it
 * to character formatting (Ctrl+Space) or paragraph formatting (Ctrl+Q); direction always stays.
 */
export function clearFormatting(
  ed: Editor,
  all: boolean,
  parts: { run: boolean; para: boolean } = { run: true, para: true }
) {
  const [a, b] = ed.ordered();
  const whole = ed.collapsed;
  ed.group(() => {
    for (const p of selected(ed)) {
      const from = whole || p.id !== a.pid ? 0 : a.off;
      const to = whole || p.id !== b.pid ? paragraphLength(p) : b.off;
      let pos = 0;
      for (const i of p.inlines) {
        const len = inlineLength(i);
        if (parts.run && pos < to && pos + len > from)
          i.rPr = strip(i.rPr, n => RUN_KEEP.includes(n) && (!all || n !== 'rStyle'));
        pos += len;
      }
      const keepPara = (n: string) =>
        (PARA_KEEP.includes(n) || DIRECTION.includes(n)) && (!all || n !== 'pStyle');
      if (parts.para) p.pPr = strip(p.pPr, keepPara);
      if (parts.run)
        p.pPr = withProp(
          p.pPr,
          'pPr',
          'rPr',
          strip(child(p.pPr, 'rPr'), n => RUN_KEEP.includes(n) && (!all || n !== 'rStyle'))
        );
      bumpRev(p);
    }
  });
}

/** Direct formatting at the caret, as element name and a short value, for "Reveal Formatting". */
export function directFormatting(ed: Editor): {
  para: [string, string][];
  run: [string, string][];
} {
  const at = ed.formatAt();
  const value = (el: Element): string => {
    const v = attr(el, 'val');
    switch (el.localName) {
      case 'sz':
      case 'szCs':
        return `${+(v ?? 0) / 2} pt`;
      case 'rFonts':
        return attr(el, 'cs') ?? attr(el, 'ascii') ?? attr(el, 'asciiTheme') ?? '';
      case 'color':
      case 'shd':
        return '#' + (v === 'clear' ? (attr(el, 'fill') ?? '') : (v ?? ''));
      default:
        return (
          v ??
          Array.from(el.attributes)
            .map(x => `${x.localName}=${x.value}`)
            .join(' ')
        );
    }
  };
  const list = (el: Element | null, skip: string[]) =>
    kids(el)
      .filter(c => !skip.includes(c.localName))
      .map((c): [string, string] => [c.localName, value(c)]);
  return { para: list(at.pPr, PARA_KEEP), run: list(at.rPr, RUN_KEEP) };
}
