import type { PageEdit } from './types/page-ops-page-edit.types';

/**
 * The page edit that takes `edit` back exactly, fields included: a turn the other way, the page
 * moved back to where it was, or a copied or blank page deleted again. A copy or a blank page
 * gets no fields of its own, so deleting it leaves every field as it was. Null for edits that
 * cannot be reversed by another page edit.
 */
export function inversePageEdit(edit: PageEdit): PageEdit | null {
  switch (edit.kind) {
    case 'rotate':
      return { ...edit, degrees: edit.degrees === 180 ? 180 : edit.degrees === 90 ? -90 : 90 };
    case 'move':
      return { kind: 'move', page: edit.to, to: edit.page };
    case 'duplicate':
      return { kind: 'delete', page: edit.page + 1 };
    case 'blank':
      return { kind: 'delete', page: edit.after + 1 };
    default:
      return null;
  }
}
