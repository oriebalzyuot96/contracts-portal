/** Borders of single table cells (w:tcBorders), on every side and both diagonals, written in schema order. */
import type { TableCell } from './model';
import { attr, child, kids, make, numAttr, withProp } from './xml';

export type CellSide = 'top' | 'left' | 'bottom' | 'right' | 'tl2br' | 'tr2bl';

export interface CellBorderSpec {
  sides: readonly CellSide[];
  /** A w:val line style; 'nil' takes the border away. */
  line: string;
  /** Eighths of a point. */
  size: number;
  /** RRGGBB or 'auto'. */
  color: string;
}

/** Children of w:tcBorders in the order the schema wants them. */
const ORDER = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV', 'tl2br', 'tr2bl'];
const ALIASES: Record<string, string> = { start: 'left', end: 'right' };

/** Sets the border of the chosen sides of a cell; its other sides keep what they had. */
export function setCellBorders(cell: TableCell, spec: CellBorderSpec): void {
  const own = child(cell.tcPr, 'tcBorders');
  const el = make('tcBorders');
  const kept = new Map<string, Element>();
  for (const c of kids(own)) kept.set(ALIASES[c.localName] ?? c.localName, c);
  for (const side of ORDER) {
    if ((spec.sides as readonly string[]).includes(side))
      el.appendChild(
        spec.line === 'nil'
          ? make(side, { val: 'nil' })
          : make(side, { val: spec.line, sz: String(spec.size), space: '0', color: spec.color })
      );
    else if (kept.has(side)) el.appendChild(kept.get(side)!.cloneNode(true) as Element);
  }
  cell.tcPr = withProp(cell.tcPr, 'tcPr', 'tcBorders', kids(el).length ? el : null);
}

/** The border of one side as written in the cell, or null when it has none. */
export function cellBorder(cell: TableCell, side: CellSide): { line: string; size: number; color: string } | null {
  const own = child(cell.tcPr, 'tcBorders');
  const el = kids(own).find(c => (ALIASES[c.localName] ?? c.localName) === side);
  if (!el) return null;
  return {
    line: attr(el, 'val') ?? 'single',
    size: numAttr(el, 'sz') ?? 4,
    color: attr(el, 'color') ?? 'auto',
  };
}
