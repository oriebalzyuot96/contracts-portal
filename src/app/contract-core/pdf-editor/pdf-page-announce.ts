import type { PageEdit } from './types/page-ops-page-edit.types';

export interface PageAnnouncement {
  readonly key: string;
  readonly params: Readonly<Record<string, number>>;
}

/** The status message that tells a screen reader what a page edit did; `count` is the page count before the edit. */
export function pageEditAnnouncement(edit: PageEdit, count: number): PageAnnouncement | null {
  switch (edit.kind) {
    case 'delete':
      return { key: 'PDF_EDITOR_PAGE_ANNOUNCE_DELETE', params: { page: edit.page, count: count - 1 } };
    case 'move':
      return { key: 'PDF_EDITOR_PAGE_ANNOUNCE_MOVE', params: { page: edit.page, to: edit.to } };
    case 'rotate':
      return edit.pages && edit.pages.length > 1
        ? { key: 'PDF_EDITOR_PAGE_ANNOUNCE_ROTATE_MANY', params: { count: edit.pages.length } }
        : { key: 'PDF_EDITOR_PAGE_ANNOUNCE_ROTATE', params: { page: edit.pages?.[0] ?? edit.page } };
    case 'duplicate':
      return { key: 'PDF_EDITOR_PAGE_ANNOUNCE_DUPLICATE', params: { page: edit.page, count: count + 1 } };
    case 'blank':
      return { key: 'PDF_EDITOR_PAGE_ANNOUNCE_BLANK', params: { page: edit.after, count: count + 1 } };
    default:
      return null;
  }
}
