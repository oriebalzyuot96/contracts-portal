import { croppedSize, resizeLayout } from '@contract-core/pdf-library/tools/page-layout';
import type {
  CleanupEdit,
  CropEdit,
  FieldBox,
  PageSizePoints,
  RemappedField,
  ResizeEdit,
} from '../../types/page-cleanup.types';
import { MIN_PAGE_POINTS, MAX_PAGE_POINTS, CLEANUP_EDIT_KINDS } from '../../constants/page-cleanup-3.constants';
export function isCleanupEdit(edit: { readonly kind: string }): edit is CleanupEdit {
  return (CLEANUP_EDIT_KINDS as readonly string[]).includes(edit.kind);
}
const validPages = (pages: readonly number[], count: number): boolean =>
  pages.length > 0 &&
  new Set(pages).size === pages.length &&
  pages.every(page => Number.isInteger(page) && page >= 0 && page < count);

/** The shown size of a page once it has been resized by `edit`. */
export function resizeTarget(edit: ResizeEdit, shown: PageSizePoints): PageSizePoints {
  const short = Math.min(edit.width, edit.height);
  const long = Math.max(edit.width, edit.height);
  const landscape =
    edit.orientation === 'landscape' || (edit.orientation === 'keep' && shown.width > shown.height);
  return landscape ? { width: long, height: short } : { width: short, height: long };
}

const finite = (value: number): boolean => Number.isFinite(value);

/** Whether a cleanup edit can be made on a document of `count` pages. */
export function cleanupEditAllowed(edit: CleanupEdit, count: number): boolean {
  if (!validPages(edit.pages, count)) return false;
  switch (edit.kind) {
    case 'removeBlank':
      return edit.pages.length < count;
    case 'crop': {
      const { top, right, bottom, left } = edit.margins;
      return [top, right, bottom, left].every(v => finite(v) && v >= 0) && edit.pages.includes(edit.page);
    }
    case 'resize':
      return (
        [edit.width, edit.height].every(
          v => finite(v) && v >= MIN_PAGE_POINTS && v <= MAX_PAGE_POINTS
        ) && edit.pages.includes(edit.page)
      );
  }
}

/** Whether a page of the given shown size stays big enough after a crop. */
export function cropLeavesPage(edit: CropEdit, shown: PageSizePoints): boolean {
  const kept = croppedSize(shown, edit.margins);
  return kept.width >= MIN_PAGE_POINTS && kept.height >= MIN_PAGE_POINTS;
}

/** The page to show once the edit is done on a document now `count` pages long. */
export function cleanupPageAfter(edit: CleanupEdit, count: number): number {
  return edit.kind === 'removeBlank'
    ? Math.max(0, Math.min(edit.pages[0], count - 1))
    : edit.page;
}

const clamp = (value: number, max: number): number => Math.max(0, Math.min(value, Math.max(0, max)));

/** Where a field ends up after the edit; null when its page is removed. */
export function cleanupRemap(
  field: FieldBox,
  edit: CleanupEdit,
  sizeOf: (page: number) => PageSizePoints | null
): RemappedField | null {
  const same = { page: field.page, x: field.x, y: field.y };
  if (edit.kind === 'removeBlank') {
    if (edit.pages.includes(field.page)) return null;
    const before = edit.pages.filter(page => page < field.page).length;
    return { ...same, page: field.page - before };
  }
  if (!edit.pages.includes(field.page)) return same;
  const size = sizeOf(field.page);
  if (!size) return same;
  if (edit.kind === 'crop') {
    const kept = croppedSize(size, edit.margins);
    return {
      page: field.page,
      x: clamp(field.x - edit.margins.left, kept.width - field.width),
      y: clamp(field.y - edit.margins.top, kept.height - field.height),
    };
  }
  const target = resizeTarget(edit, size);
  const layout = resizeLayout(size, target, edit.fit);
  const width = field.width * layout.scale;
  const height = field.height * layout.scale;
  return {
    page: field.page,
    x: clamp(field.x * layout.scale + layout.dx, target.width - width),
    y: clamp(field.y * layout.scale + layout.dy, target.height - height),
    ...(layout.scale === 1 ? {} : { width, height }),
  };
}

/** Writes the edit into an open document. Sizes are read from the pages themselves. */
export async function applyCleanupEdit(
  doc: import('@contract-core/pdf-library').PdfDocument,
  edit: CleanupEdit
): Promise<void> {
  const { cropPageShown, resizePageShown, shownPageSize } = await import('@contract-core/pdf-library');
  switch (edit.kind) {
    case 'removeBlank':
      for (const index of [...edit.pages].sort((a, b) => b - a)) doc.removePage(index);
      return;
    case 'crop':
      for (const index of edit.pages) {
        const page = doc.getPage(index);
        if (!cropLeavesPage(edit, shownPageSize(page))) throw new Error('crop leaves no page');
        cropPageShown(page, edit.margins, edit.permanent);
      }
      return;
    case 'resize':
      for (const index of edit.pages) {
        const page = doc.getPage(index);
        resizePageShown(page, resizeTarget(edit, shownPageSize(page)), edit.fit);
      }
      return;
  }
}
