import type { ClauseTemplate, PageTemplate } from '../../../../engine/building-blocks';
import type { SavedPart } from '../../../models/gallery.models';

export type GalleryStore = Record<string, SavedPart[]>;

export interface GalleryContent {
  readonly clauses: readonly ClauseTemplate[];
  readonly pages: readonly PageTemplate[];
}
