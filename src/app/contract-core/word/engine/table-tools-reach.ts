import type { TableBox } from './table-tools';
import { tableBoxes } from './table-tools';

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const PAD = 8;

function clientRect(box: TableBox, scale: number): Rect {
  const o = box.layer.getBoundingClientRect();
  return { left: o.left + box.left * scale, right: o.left + box.right * scale, top: o.top + box.top * scale, bottom: o.top + box.bottom * scale };
}

const inside = (r: Rect, x: number, y: number) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

/**
 * Whether the tools shown for `box` stay while the pointer is outside it, on its way to the corner
 * tools: inside the area that spans the table and the tools, and not over another table. Another
 * table can be nearer on that way and must not take the tools. The strip straight between the table
 * and its tools is the exception: the tools stand above the table, often over the table before it,
 * and a pointer going up to them must reach them, not be handed that other table's tools.
 */
export function keepsTools(ui: HTMLElement, box: TableBox, scale: number, e: PointerEvent): boolean {
  const table = clientRect(box, scale);
  if (inside(table, e.clientX, e.clientY)) return false;
  const area = { ...table };
  const tools: Rect = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const el of ui.querySelectorAll<HTMLElement>('.dx-tbl-tools, .dx-tbl-move')) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    area.left = Math.min(area.left, r.left);
    area.right = Math.max(area.right, r.right);
    area.top = Math.min(area.top, r.top);
    tools.left = Math.min(tools.left, r.left);
    tools.right = Math.max(tools.right, r.right);
    tools.top = Math.min(tools.top, r.top);
  }
  const reach = { left: area.left - PAD, right: area.right + PAD, top: area.top - PAD, bottom: area.bottom };
  if (!inside(reach, e.clientX, e.clientY)) return false;
  const way = { left: tools.left - PAD, right: tools.right + PAD, top: tools.top - PAD, bottom: table.top };
  if (inside(way, e.clientX, e.clientY)) return true;
  const page = (e.target as HTMLElement | null)?.closest<HTMLElement>('.dx-page');
  return !page || !tableBoxes(page).some(other => other.id !== box.id && inside(clientRect(other, scale), e.clientX, e.clientY));
}
