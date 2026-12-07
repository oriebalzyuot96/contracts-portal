import { readingOrder } from '../../pdf-field-order';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { fieldKey } from '../../shared/helper/field-key';
import type { TabOrderEdit } from '../../models/tab-order-edit.model';
const explicitIndex = (field: FieldInterfaceNew): number | null =>
  typeof field.tabIndex === 'number' && Number.isFinite(field.tabIndex) ? field.tabIndex : null;

/** Whether any field carries an explicit tab index. */
export function hasExplicitOrder(fields: readonly FieldInterfaceNew[]): boolean {
  return fields.some(field => explicitIndex(field) !== null);
}

/**
 * The order Tab follows. With no explicit indexes it is the reading order; otherwise the fields
 * with an index come first (lowest first, ties in reading order) and the rest follow in reading order.
 */
export function tabOrdered(fields: readonly FieldInterfaceNew[], rtl = false): FieldInterfaceNew[] {
  const reading = readingOrder(fields, rtl);
  if (!hasExplicitOrder(fields)) return reading;
  const rank = new Map(reading.map((field, index) => [field, index] as const));
  const explicit = reading
    .filter(field => explicitIndex(field) !== null)
    .sort((a, b) => explicitIndex(a)! - explicitIndex(b)! || rank.get(a)! - rank.get(b)!);
  return [...explicit, ...reading.filter(field => explicitIndex(field) === null)];
}

/** Each field's position (1 to n) in the order Tab follows, by field key. */
export function tabNumbers(
  fields: readonly FieldInterfaceNew[],
  rtl = false
): ReadonlyMap<string, number> {
  return new Map(tabOrdered(fields, rtl).map((field, index) => [fieldKey(field), index + 1]));
}

function renumber(order: readonly FieldInterfaceNew[]): TabOrderEdit[] {
  return order
    .map((field, index) => ({ field, number: index + 1 }))
    .filter(({ field, number }) => explicitIndex(field) !== number)
    .map(({ field, number }) => ({ id: fieldKey(field), change: { tabIndex: number } }));
}

/** Numbers every field by reading order, 1 to n. */
export function orderByReading(fields: readonly FieldInterfaceNew[], rtl = false): TabOrderEdit[] {
  return renumber(readingOrder(fields, rtl));
}

/** Moves one field earlier (-1) or later (1) in the order and numbers every field 1 to n. */
export function moveInOrder(
  fields: readonly FieldInterfaceNew[],
  rtl: boolean,
  id: string,
  delta: -1 | 1
): TabOrderEdit[] {
  const order = tabOrdered(fields, rtl);
  const from = order.findIndex(field => fieldKey(field) === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return [];
  const moved = [...order];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  return renumber(moved);
}

/** Clears the explicit index of every field that has one. */
export function resetOrder(fields: readonly FieldInterfaceNew[]): TabOrderEdit[] {
  return fields
    .filter(field => explicitIndex(field) !== null)
    .map(field => ({ id: fieldKey(field), change: { tabIndex: undefined } }));
}

/** The signer fills none of these, so signing steps over them. */
const EXCLUDED_IN_APPROVAL: readonly FieldType[] = [
  FieldType.HijriDate,
  FieldType.SignDate,
  FieldType.QrCode,
];

/** The fields Next and Previous step through. */
export function navigableOrder(
  fields: readonly FieldInterfaceNew[],
  approval: boolean,
  rtl = false
): FieldInterfaceNew[] {
  return tabOrdered(
    approval ? fields.filter(field => !EXCLUDED_IN_APPROVAL.includes(field.type)) : fields,
    rtl
  );
}

/**
 * The field a step from the current one reaches. Wraps at both ends unless told not to, in which
 * case it is null past the first or last field so the caller can let focus leave.
 */
export function stepTarget(
  order: readonly FieldInterfaceNew[],
  currentId: string | null,
  direction: 1 | -1,
  wrap: boolean
): FieldInterfaceNew | null {
  const count = order.length;
  if (!count) return null;
  const index = currentId === null ? -1 : order.findIndex(f => fieldKey(f) === currentId);
  if (index < 0) return order[direction === 1 ? 0 : count - 1];
  const next = index + direction;
  if (!wrap && (next < 0 || next >= count)) return null;
  return order[(next + count) % count];
}

/** Whether selecting the field also tells the screen; a QR code is selected in the editor only. */
export function opensFieldPanel(field: FieldInterfaceNew): boolean {
  return field.type !== FieldType.QrCode;
}
