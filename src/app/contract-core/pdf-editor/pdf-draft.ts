import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { DRAFT_MAX_CHARS, DRAFT_KEY_PREFIX } from './constants/draft.constants';
import type { DraftField } from './models/draft-field.model';
import type { Draft } from './models/draft.model';

export function draftKeyOf(documentKey: string | null | undefined): string | null {
  return documentKey ? DRAFT_KEY_PREFIX + documentKey : null;
}

export function draftFieldsOf(
  fields: readonly FieldInterfaceNew[],
  idOf: (field: FieldInterfaceNew) => string
): DraftField[] {
  return fields.map(field => ({
    id: idOf(field),
    page: field.page,
    x: field.position?.x ?? 0,
    y: field.position?.y ?? 0,
    width: field.size?.width,
    height: field.size?.height,
  }));
}

/** The text to store, or null when it would be over the size cap. */
export function serializeDraft(fields: readonly DraftField[], now: number): string | null {
  const text = JSON.stringify({ savedAt: now, fields } satisfies Draft);
  return text.length > DRAFT_MAX_CHARS ? null : text;
}

export function parseDraft(raw: string | null): Draft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Draft>;
    if (typeof value?.savedAt !== 'number' || !Array.isArray(value.fields)) return null;
    const fields = value.fields.filter(
      f => f && typeof f.id === 'string' && Number.isFinite(f.page) && Number.isFinite(f.x) && Number.isFinite(f.y)
    );
    return { savedAt: value.savedAt, fields };
  } catch {
    return null;
  }
}

/** The geometry changes that would put the draft's layout onto the fields that still exist. */
export function draftEdits(
  draft: Draft,
  current: readonly DraftField[]
): { id: string; change: Partial<FieldInterfaceNew> }[] {
  const now = new Map(current.map(field => [field.id, field] as const));
  const edits: { id: string; change: Partial<FieldInterfaceNew> }[] = [];
  for (const saved of draft.fields) {
    const field = now.get(saved.id);
    if (!field || sameGeometry(saved, field)) continue;
    const change: Partial<FieldInterfaceNew> = { page: saved.page, position: { x: saved.x, y: saved.y } };
    if (saved.width !== undefined && saved.height !== undefined) {
      change.size = { width: saved.width, height: saved.height };
    }
    edits.push({ id: saved.id, change });
  }
  return edits;
}

export function draftDiffers(draft: Draft, current: readonly DraftField[]): boolean {
  return draftEdits(draft, current).length > 0;
}

function sameGeometry(a: DraftField, b: DraftField): boolean {
  return (
    a.page === b.page &&
    a.x === b.x &&
    a.y === b.y &&
    (a.width === undefined || a.width === b.width) &&
    (a.height === undefined || a.height === b.height)
  );
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readDraft(key: string, store: Storage | null = storage()): Draft | null {
  try {
    return parseDraft(store?.getItem(key) ?? null);
  } catch {
    return null;
  }
}

export function writeDraft(
  key: string,
  fields: readonly DraftField[],
  now: number,
  store: Storage | null = storage()
): boolean {
  const text = serializeDraft(fields, now);
  try {
    if (text === null) {
      store?.removeItem(key);
      return false;
    }
    store?.setItem(key, text);
    return !!store;
  } catch {
    return false;
  }
}

export function clearDraft(key: string, store: Storage | null = storage()): void {
  try {
    store?.removeItem(key);
  } catch {
    // Storage may be unavailable; there is nothing to clear then.
  }
}
