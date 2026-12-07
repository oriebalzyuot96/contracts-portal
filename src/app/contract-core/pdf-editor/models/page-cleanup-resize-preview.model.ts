import { type ResizeLayout } from '@contract-core/pdf-library/models/tools-resize-layout.model';
import type { PageSizePoints } from '../types/page-cleanup.types';

export interface ResizePreview {
  readonly target: PageSizePoints;
  readonly layout: ResizeLayout;
  readonly source: PageSizePoints;
}
