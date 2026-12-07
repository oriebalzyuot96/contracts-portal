/**
 * A selection of table cells drawn as word processors draw it: whole cells tinted, between the
 * anchor and focus cells, instead of the text marks that run through the cells in reading order.
 */
import { CellRef, Editor } from './editor';
import { rowSlots } from './table-ops';
import { tableBoxes } from './table-tools';

export interface TableSelectionHost {
  readonly editor: Editor;
  readonly pages: HTMLElement;
}

export class TableSelection {
  /** A row, column or table chosen with the table tools counts as a cell selection even when it is one cell. */
  private pinned = false;
  private cells = false;

  constructor(private readonly host: TableSelectionHost) {}

  /** Whether the selection is a block of whole cells, as the floating bar's table tools need. */
  get active(): boolean {
    return this.cells;
  }

  pin() {
    this.pinned = true;
    this.update();
  }

  dispose() {
    this.clear();
  }

  /** Draws the cell selection, or takes it away; called after each selection change. */
  update() {
    const ed = this.host.editor;
    if (ed.collapsed) this.pinned = false;
    this.clear();
    const anchor = ed.collapsed ? null : ed.cellAt(ed.sel.anchor);
    const focus = anchor && ed.cellAt(ed.sel.focus);
    if (!anchor || !focus || anchor.table !== focus.table) return;
    if (anchor.cell === focus.cell && !this.pinned) return;
    this.cells = this.paint(anchor, focus);
  }

  private clear() {
    this.cells = false;
    this.host.pages.querySelectorAll('.dx-cellsel').forEach(e => e.remove());
    this.host.pages.classList.remove('dx-cell-selecting');
  }

  private paint(anchor: CellRef, focus: CellRef): boolean {
    const span = (ref: CellRef) => rowSlots(ref.table.rows[ref.rowIndex]).find(s => s.cell === ref.cell)?.span ?? 1;
    const rowFrom = Math.min(anchor.rowIndex, focus.rowIndex);
    const rowTo = Math.max(anchor.rowIndex, focus.rowIndex);
    const gridFrom = Math.min(anchor.grid, focus.grid);
    const gridTo = Math.max(anchor.grid + span(anchor) - 1, focus.grid + span(focus) - 1);
    const id = anchor.table.id;
    const pages = new Set<HTMLElement>();
    this.host.pages.querySelectorAll<HTMLElement>(`.dx-grip[data-table="${id}"]`).forEach(g => {
      const page = g.closest<HTMLElement>('.dx-page');
      if (page) pages.add(page);
    });
    let painted = false;
    for (const page of pages)
      for (const box of tableBoxes(page)) {
        if (box.id !== id) continue;
        const rows = box.rows.filter(r => r.index >= rowFrom && r.index <= rowTo);
        const columns = box.columns.filter(c => c.index >= gridFrom && c.index <= gridTo);
        if (!rows.length || !columns.length) continue;
        const left = Math.min(...columns.map(c => c.from));
        const top = Math.min(...rows.map(r => r.from));
        const mark = document.createElement('div');
        mark.className = 'dx-cellsel';
        mark.style.cssText = `left:${left}px;top:${top}px;width:${Math.max(...columns.map(c => c.to)) - left}px;height:${Math.max(...rows.map(r => r.to)) - top}px`;
        box.layer.appendChild(mark);
        painted = true;
      }
    if (painted) this.host.pages.classList.add('dx-cell-selecting');
    return painted;
  }
}
