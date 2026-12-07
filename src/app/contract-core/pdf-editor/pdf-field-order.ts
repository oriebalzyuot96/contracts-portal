import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { rectOf } from './pdf-geometry';

/**
 * Fields in the order a person reads the page: page by page, line by line, and along each line
 * from the reading side (right to left for RTL). Fields whose middles are closer than half the
 * smaller height share a line, so a field a few points higher or lower stays in its row.
 */
export function readingOrder(
  fields: readonly FieldInterfaceNew[],
  rtl = false
): FieldInterfaceNew[] {
  const byPage = new Map<number, { field: FieldInterfaceNew; mid: number; height: number }[]>();
  for (const field of fields) {
    const rect = rectOf(field);
    const page = field.page ?? 0;
    const list = byPage.get(page) ?? [];
    list.push({ field, mid: rect.y + rect.height / 2, height: rect.height });
    byPage.set(page, list);
  }
  const result: FieldInterfaceNew[] = [];
  for (const page of [...byPage.keys()].sort((a, b) => a - b)) {
    const items = byPage.get(page)!.sort((a, b) => a.mid - b.mid);
    const rows: (typeof items)[] = [];
    for (const item of items) {
      const row = rows[rows.length - 1];
      const last = row?.[row.length - 1];
      if (last && Math.abs(item.mid - last.mid) < Math.min(item.height, last.height) / 2) {
        row.push(item);
      } else {
        rows.push([item]);
      }
    }
    for (const row of rows) {
      row.sort((a, b) => {
        const delta = rectOf(a.field).x - rectOf(b.field).x;
        return rtl ? -delta : delta;
      });
      result.push(...row.map(item => item.field));
    }
  }
  return result;
}
