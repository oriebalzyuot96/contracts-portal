import { type Cancel, scheduleFrame } from '../core/utils/schedule.util';
import type { DefsState } from './defs.types';
import type { Editor } from './editor';
import { type Table, bumpRev, walkParagraphs } from './model';
import { type TableLookOptions, ensureTableStyle, setTableStyleId, settleTableLook, writeTableLook } from './table-styles';
import { attr, childrenNamed } from './xml';

export interface TableStyleSpec {
  style?: string | null;
  look?: TableLookOptions;
}

/**
 * The tables a table style change reaches: every table holding one of the ranges selected together,
 * or the table at the caret.
 */
export function styleTargets(editor: Editor): Table[] {
  const ranges = editor.targets;
  const cells = ranges ? ranges.map(r => editor.cellAt(r.focus)) : [editor.cellAt()];
  return [...new Set(cells.flatMap(c => (c ? [c.table] : [])))];
}

function hasStyle(styles: Document | null, id: string): boolean {
  return !!styles && childrenNamed(styles.documentElement, 'style').some(s => attr(s, 'styleId') === id);
}

/**
 * Shows a table style on the tables it would reach without editing the document: no undo step,
 * no change notice, so nothing saves or sends it. Each change waits for the next frame and lays out
 * once, however many arrive before it. `release` puts the tables back at once, before a real edit.
 */
export class TableStylePreview {
  private saved: { table: Table; tblPr: Element | null }[] | null = null;
  private defs: DefsState | null = null;
  private wanted: TableStyleSpec | null = null;
  private cancelFrame: Cancel | null = null;

  constructor(
    private readonly editor: Editor,
    private readonly redraw: () => void,
    private readonly frame: (fn: () => void) => Cancel = scheduleFrame
  ) {}

  /** Whether a preview is on the tables now. */
  get showing(): boolean {
    return !!this.saved;
  }

  show(spec: TableStyleSpec): void {
    this.wanted = spec;
    this.schedule();
  }

  clear(): void {
    this.wanted = null;
    if (this.saved || this.cancelFrame) this.schedule();
  }

  /** Puts the tables and the style sheet back as they were, now and without drawing. */
  release(): void {
    this.cancelFrame?.();
    this.cancelFrame = null;
    this.wanted = null;
    this.restore();
  }

  private schedule(): void {
    if (this.cancelFrame) return;
    this.cancelFrame = this.frame(() => {
      this.cancelFrame = null;
      this.apply();
    });
  }

  private apply(): void {
    const touched = new Set(this.restore());
    const spec = this.wanted;
    if (spec) {
      const tables = styleTargets(this.editor);
      this.saved = tables.map(table => ({ table, tblPr: table.tblPr }));
      const doc = this.editor.doc;
      if (spec.style && !hasStyle(doc.defs.styles, spec.style)) {
        this.defs = doc.defs;
        doc.editDefs(d => ensureTableStyle(d.styles(), spec.style!));
      }
      for (const table of tables) {
        if (spec.style !== undefined) setTableStyleId(table, spec.style);
        if (spec.look) writeTableLook(table, spec.look);
        else if (spec.style) settleTableLook(table);
        touched.add(table);
      }
    }
    if (!touched.size) return;
    for (const table of touched) for (const p of walkParagraphs([table])) bumpRev(p);
    this.redraw();
  }

  /** Undoes the preview on the model; returns the tables it touched. */
  private restore(): Table[] {
    const saved = this.saved ?? [];
    for (const { table, tblPr } of saved) table.tblPr = tblPr;
    if (this.defs) this.editor.doc.restoreDefs(this.defs);
    this.saved = null;
    this.defs = null;
    return saved.map(s => s.table);
  }
}
