import { InjectionToken } from '@angular/core';
import type { PageEditor } from '../types/image-tools.types';

/** The editor's page-edit path; the editor provides the real one, so nothing changes without it. */
export const PAGE_EDITOR = new InjectionToken<PageEditor>('IMAGE_TOOLS_PAGE_EDITOR', {
  providedIn: 'root',
  factory: () => async () => false,
});
