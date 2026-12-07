import { APPEARANCE_KEYS } from '../../constants/dom-field-layer.constants';
import type { FieldAppearance } from '../../models/dom-field-layer-field-appearance.model';

const PARTS = Object.keys(APPEARANCE_KEYS) as (keyof FieldAppearance)[];
const FLAT_KEYS = new Set<string>(Object.values(APPEARANCE_KEYS));

type Plain = Record<string, unknown>;

const isPlain = (value: unknown): value is Plain =>
  !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;

const usable = (value: unknown): value is string | number =>
  typeof value === 'string' || typeof value === 'number';

/**
 * The API keeps a field's look under `formatting.appearance`; the editor keeps it as flat
 * properties on the field. This returns the flat properties for a field read from the API.
 */
export function appearanceFromFormatting(field: unknown): Record<string, string | number> {
  const stored = isPlain(field) && isPlain(field['formatting']) ? field['formatting']['appearance'] : null;
  const flat: Record<string, string | number> = {};
  if (!isPlain(stored)) return flat;
  for (const part of PARTS) {
    const value = stored[part];
    if (usable(value)) flat[APPEARANCE_KEYS[part]] = value;
  }
  return flat;
}

/** A field read from the API with its look spread onto the flat properties the editor reads. */
export function withFlatAppearance<T>(field: T): T {
  const flat = appearanceFromFormatting(field);
  return Object.keys(flat).length ? { ...field, ...flat } : field;
}

function foldField(field: Plain): Plain {
  const { ...rest } = field;
  const look: Plain = {};
  for (const part of PARTS) {
    const key = APPEARANCE_KEYS[part];
    if (usable(rest[key])) look[part] = rest[key];
    delete rest[key];
  }
  const formatting = isPlain(rest['formatting']) ? { ...rest['formatting'] } : {};
  if (Object.keys(look).length) formatting['appearance'] = look;
  else delete formatting['appearance'];
  rest['formatting'] = formatting;
  return rest;
}

/**
 * A request body with every field's flat look moved under `formatting.appearance`, wherever the
 * fields sit in it. Objects without a look are returned as they are, so nothing else is copied.
 */
export function foldAppearanceInPayload<T>(payload: T): T {
  if (Array.isArray(payload)) {
    let changed = false;
    const next = payload.map(item => {
      const folded = foldAppearanceInPayload(item);
      if (folded !== item) changed = true;
      return folded;
    });
    return (changed ? next : payload) as T;
  }
  if (!isPlain(payload)) return payload;
  let source: Plain = payload;
  if (Object.keys(payload).some(key => FLAT_KEYS.has(key))) source = foldField(payload);
  let out: Plain | null = source === payload ? null : source;
  for (const [key, value] of Object.entries(source)) {
    if (typeof value !== 'object' || value === null) continue;
    const folded = foldAppearanceInPayload(value);
    if (folded === value) continue;
    out ??= { ...source };
    out[key] = folded;
  }
  return (out ?? payload) as T;
}
