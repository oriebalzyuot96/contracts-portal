import { MergeFileState } from '../../enums/pdf-merge-file-state.enum';
import { MergePlacement } from '../../enums/pdf-merge-placement.enum';
import type { MergePdfFile } from '../../types/merge-pdf.types';

/** The list with the file `id` moved to position `to` (0-based, kept inside the list). */
export function moveFile(
  list: readonly MergePdfFile[],
  id: string,
  to: number
): readonly MergePdfFile[] {
  const from = list.findIndex(file => file.id === id);
  const target = Math.max(0, Math.min(list.length - 1, to));
  if (from < 0 || from === target) return list;
  const next = [...list];
  const [file] = next.splice(from, 1);
  next.splice(target, 0, file);
  return next;
}

/** The files that will be merged, in list order. */
export function mergeableFiles(list: readonly MergePdfFile[]): MergePdfFile[] {
  return list.filter(file => file.state === MergeFileState.Ready && !!file.bytes);
}

/** The files that cannot be used and will be left out. */
export function skippedFiles(list: readonly MergePdfFile[]): MergePdfFile[] {
  return list.filter(
    file => file.state === MergeFileState.Protected || file.state === MergeFileState.Unreadable
  );
}

/**
 * A page number typed by the person (1-based, Western or Arabic-Indic digits); null when it is
 * not a whole number from 1 to `pageCount`.
 */
export function pageNumberFrom(text: string, pageCount: number): number | null {
  const western = text.trim().replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));
  if (!/^\d+$/.test(western)) return null;
  const page = Number(western);
  return page >= 1 && page <= pageCount ? page : null;
}

/** Where the merged pages go, as a 0-based index in a document of `pageCount` pages. */
export function insertionIndex(
  placement: MergePlacement,
  afterPage: number | null,
  pageCount: number
): number | null {
  switch (placement) {
    case MergePlacement.Start:
      return 0;
    case MergePlacement.End:
      return pageCount;
    default:
      return afterPage === null ? null : Math.min(pageCount, Math.max(0, afterPage));
  }
}
