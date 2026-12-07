import { Block, Table, walkParagraphs, walkTables } from '../model';
import { setTableStyleId, writeTableLook } from '../table-styles';
import { withProp } from '../xml';
import { TABLE_DESIGN_LOOK, TABLE_OWN_LOOK, CELL_OWN_LOOK } from './improve.constants';
import type { TouchParagraph } from './improve.types';

/** Every table of the blocks, nested ones included. */
export function findTables(blocks: Block[]): Table[] {
  return [...walkTables(blocks)];
}

/**
 * Gives the tables a gallery style and the look that shows its header row, as the table style
 * gallery does; the style must already be in the style sheet. The borders and shading set on the
 * table, its rows and its cells by hand go, since they would hide the design. Text, widths and
 * merges are not touched. Returns how many tables changed.
 */
export function restyleTables(found: readonly Table[], style: string, touch: TouchParagraph): number {
  for (const table of found) {
    setTableStyleId(table, style);
    writeTableLook(table, TABLE_DESIGN_LOOK);
    for (const name of TABLE_OWN_LOOK) table.tblPr = withProp(table.tblPr, 'tblPr', name, null);
    for (const row of table.rows) {
      row.head = row.head.filter(el => el.localName !== 'tblPrEx');
      for (const cell of row.cells) for (const name of CELL_OWN_LOOK) if (cell.tcPr) cell.tcPr = withProp(cell.tcPr, 'tcPr', name, null);
    }
    for (const p of walkParagraphs([table])) touch(p);
  }
  return found.length;
}
