import type { PageEdit } from '../../types/page-ops-page-edit.types';
import { isCleanupEdit } from './page-cleanup-edit';
import type { CleanupHistoryDeps } from '../../models/page-cleanup-cleanup-history-deps.model';

/**
 * Edits undone by putting the whole document back: cleanups, whole-file rewrites, properties,
 * pages inserted from another PDF, pages flattened to pictures, a deleted page, redactions, and text applied
 * from Edit PDF. A deleted page's fields come back through the history's own field snapshot.
 */
export function undoneBySnapshot(edit: PageEdit): boolean {
  return (
    isCleanupEdit(edit) ||
    edit.kind === 'replace' ||
    edit.kind === 'metadata' ||
    edit.kind === 'insertPdf' ||
    edit.kind === 'overlay' ||
    edit.kind === 'flatten' ||
    edit.kind === 'delete' ||
    edit.kind === 'redact'
  );
}

/**
 * Makes a page cleanup, a whole-file rewrite (Bates, labels, stamps) or a properties edit as one
 * step of the screen's undo history: undo puts back the document as it was with every field
 * where it stood, redo makes the edit again. Resolves null when there is nothing to record into,
 * so the edit is made the ordinary way.
 */
export async function recordCleanupStep(
  edit: PageEdit,
  confirmed: boolean,
  deps: CleanupHistoryDeps
): Promise<boolean | null> {
  const history = deps.history;
  if (!undoneBySnapshot(edit) || !history?.recordDocumentStep) return null;
  const bytes = await deps.readDocument();
  if (!bytes) return null;
  const fields = deps.fields();
  const full = edit.kind === 'delete' ? (deps.fullFields?.() ?? []) : [];
  return history.recordDocumentStep(() => deps.run(confirmed), {
    undo: async () => {
      const restored = await deps.restoreDocument(bytes);
      if (restored) {
        if (edit.kind !== 'delete') deps.restoreFields(fields);
        else if (full.length) deps.putBack?.(full);
      }
      return restored;
    },
    redo: () => deps.run(true),
    restoresFields: edit.kind === 'delete',
  });
}
