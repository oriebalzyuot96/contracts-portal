import { PdfDict } from '../objects';
import type { AutoTagReport } from '../types/accessibility-autotag.types';
import type { TagPlan } from '../accessibility/autotag/tag-plan';

export interface PageContext {
  readonly levels: ReadonlyMap<string, number>;
  readonly repeatedImages: ReadonlySet<number>;
  readonly report: AutoTagReport;
  readonly plan: TagPlan;
  /** Parent fields already given an accessible name. */
  readonly namedParents: Set<PdfDict>;
}
