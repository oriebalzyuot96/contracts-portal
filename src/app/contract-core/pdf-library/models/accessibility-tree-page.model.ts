import type { PdfPage } from '../page';
import type { PlannedElement } from '../types/accessibility-autotag.types';
import type { RewrittenContent } from './accessibility-rewritten-content.model';

export interface TreePage {
  readonly page: PdfPage;
  readonly elements: PlannedElement[];
  readonly content: RewrittenContent;
}
