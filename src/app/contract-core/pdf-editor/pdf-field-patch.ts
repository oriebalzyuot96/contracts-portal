import type { PdfFieldStore } from './services/field-store/pdf-field-store.service';
import type { FieldPatch } from './models/field-patch.model';
/**
 * Applies a screen's change to a placed field as one undo step in the editor, then reports it
 * like any other edit (`edited`), so a screen that keeps its own undo history records it too.
 * Returns false when there is no such field or nothing to change.
 */
export function applyFieldPatch(
  store: Pick<PdfFieldStore, 'byId' | 'patch'>,
  detail: FieldPatch | null | undefined,
  edited: () => void
): boolean {
  const id = detail?.id == null ? '' : String(detail.id);
  if (!id || !detail?.change || !Object.keys(detail.change).length) return false;
  if (!store.byId().has(id)) return false;
  store.patch(id, detail.change);
  edited();
  return true;
}
