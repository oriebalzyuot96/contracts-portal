import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { fieldKey } from '../../services/field-store/pdf-field-store.service';

const SAMPLE = 48;

/** Fingerprint large strings without comparing every character (signatures, stamps). */
function largeStringToken(value: string): string {
  if (value.length <= SAMPLE * 2) return value;
  return `${value.length}:${value.slice(0, SAMPLE)}:${value.slice(-SAMPLE)}`;
}

function valueToken(value: unknown): string {
  if (value === true) return '1';
  if (value === false || value == null) return '0';
  const s = String(value);
  return largeStringToken(s);
}

/** Stable token for host → editor sync; avoids deep-equal on huge field payloads. */
export function hostFieldToken(field: FieldInterfaceNew): string {
  const dv = field.defaultValue;
  const dvPart =
    typeof dv === 'string' ? largeStringToken(dv) : valueToken(dv);
  const fmt = field.formatting;
  const fmtPart = fmt
    ? `${fmt.fontSize ?? ''}|${fmt.fontFamily ?? ''}|${fmt.color ?? ''}|${fmt.bold ? 1 : 0}|${fmt.italic ? 1 : 0}`
    : '';
  return [
    fieldKey(field),
    field.page ?? 0,
    field.position?.x ?? 0,
    field.position?.y ?? 0,
    field.size?.width ?? 0,
    field.size?.height ?? 0,
    field.type,
    field.required ? 1 : 0,
    field.rotation ?? 0,
    field.immutable ? 1 : 0,
    field.moveable === true ? 1 : 0,
    field.resizeable === true ? 1 : 0,
    dvPart,
    valueToken(field.value),
    field.description ?? '',
    fmtPart,
    field.isOverlayImageVisible ? 1 : 0,
  ].join('\u0001');
}

export function sameHostFields(
  a: readonly FieldInterfaceNew[],
  b: readonly FieldInterfaceNew[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (hostFieldToken(a[i]) !== hostFieldToken(b[i])) return false;
  }
  return true;
}

export function sameHostFieldsByDocument(
  a: Record<string, FieldInterfaceNew[]>,
  b: Record<string, FieldInterfaceNew[]>
): boolean {
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    if (keysA[i] !== keysB[i]) return false;
  }
  for (const key of keysA) {
    if (!sameHostFields(a[key] ?? [], b[key] ?? [])) return false;
  }
  return true;
}

function sameShallow(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => left[key] === right[key]);
}

/**
 * Whether putting `sent` in place of `held` would change nothing the editor draws or keeps: every
 * property equal, nested objects compared one level down. `positionSet` is left out because the
 * field store sets it on every field it takes.
 */
export function sameFieldContent(
  sent: FieldInterfaceNew,
  held: FieldInterfaceNew | undefined
): boolean {
  if (!held) return false;
  const left = sent as unknown as Record<string, unknown>;
  const right = held as unknown as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  keys.delete('positionSet');
  for (const key of keys) {
    if (!sameShallow(left[key], right[key])) return false;
  }
  return true;
}

/**
 * Writes the values a signer filled in `sent` over the fields of the same key in `held`. The array
 * is kept and only the changed fields are swapped for new objects, so a list bound to a component
 * input does not count as a new list.
 */
export function takeFilledValues(
  held: FieldInterfaceNew[] | undefined,
  sent: readonly FieldInterfaceNew[]
): void {
  if (!held?.length || !sent.length) return;
  const byKey = new Map(sent.map(field => [fieldKey(field), field] as const));
  held.forEach((field, index) => {
    const filled = byKey.get(fieldKey(field));
    if (
      !filled ||
      (filled.defaultValue === field.defaultValue &&
        filled.value === field.value &&
        filled.isOverlayImageVisible === field.isOverlayImageVisible)
    ) {
      return;
    }
    held[index] = {
      ...field,
      defaultValue: filled.defaultValue,
      value: filled.value,
      isOverlayImageVisible: filled.isOverlayImageVisible,
    };
  });
}
