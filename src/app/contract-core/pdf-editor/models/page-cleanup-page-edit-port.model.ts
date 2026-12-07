import { type Signal } from '@angular/core';
import type { PageEdit } from '../types/page-ops-page-edit.types';
import type { FieldBox } from '../types/page-cleanup.types';

/** What the page cleanup dialogs need from the editor beyond the PDF library host. */
export interface PageEditPort {
  /** The shown PDF changes whenever this does. */
  readonly documentRevision: Signal<number>;
  /** Makes the change as one undo step; false when it was refused or failed. */
  applyEdit(edit: PageEdit): Promise<boolean>;
  /** The fields placed on the pages, in shown points. */
  fields(): readonly FieldBox[];
  /** A picture of a page about `width` CSS pixels wide, or null when it cannot be drawn. */
  renderPage(pageIndex: number, width: number): Promise<HTMLCanvasElement | null>;
}
