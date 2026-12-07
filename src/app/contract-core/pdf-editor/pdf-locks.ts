import { fieldKey } from './shared/helper/field-key';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

/**
 * Locks made in the editor on fields a screen owns. The screen's form has no place for them (its
 * `immutable` means "belongs to another party" and is sent to the backend), so the editor keeps
 * them and puts them back each time the screen hands its fields over again. Fields the screen
 * itself marked immutable are not the editor's to unlock.
 */
export class EditorLocks {
  private readonly ids = new Set<string>();

  /** Whether the editor locked this field (as opposed to the screen). */
  has(field: FieldInterfaceNew): boolean {
    return this.ids.has(fieldKey(field));
  }

  /** Records fields as locked or unlocked by the editor. */
  set(ids: readonly string[], locked: boolean): void {
    for (const id of ids) {
      if (locked) this.ids.add(id);
      else this.ids.delete(id);
    }
  }

  /** The screen's fields with the editor's locks put back; untouched fields keep their identity. */
  apply(fields: readonly FieldInterfaceNew[]): FieldInterfaceNew[] {
    if (!this.ids.size) return [...fields];
    return fields.map(field =>
      this.ids.has(fieldKey(field)) && !field.immutable
        ? { ...field, immutable: true, isLocked: true }
        : field
    );
  }

  /**
   * Takes the locks a screen saved with its fields (`isLocked`). Fields the editor already knows
   * keep the editor's own state, so a lock undone here is not brought back by a stale value.
   */
  restore(fields: readonly FieldInterfaceNew[], known: (key: string) => boolean): void {
    for (const field of fields) {
      const key = fieldKey(field);
      if (field.isLocked === true && !known(key)) this.ids.add(key);
    }
  }

  /** Forgets locks on fields that are gone. */
  prune(fields: readonly FieldInterfaceNew[]): void {
    const present = new Set(fields.map(fieldKey));
    for (const id of [...this.ids]) if (!present.has(id)) this.ids.delete(id);
  }

  clear(): void {
    this.ids.clear();
  }
}

/**
 * Whether the editor's Lock / Unlock may act on the field. The editor owns its fields, so any of
 * them; on a screen that owns the fields, an unlocked field or one the editor locked itself.
 */
export function canToggleLock(
  field: FieldInterfaceNew,
  hostOwned: boolean,
  locks: EditorLocks
): boolean {
  return !hostOwned || !field.immutable || locks.has(field);
}
