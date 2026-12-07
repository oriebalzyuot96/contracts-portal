import type { ClassifiedBlock, FoundTable } from '../types/accessibility-analysis.types';
import type { PageScan } from '../types/accessibility-autotag.types';
import { ArtifactReason } from '../enums/accessibility-autotag-report.enum';

/** A page after its running text and tables are found, ready for heading levels. */
export interface PageAnalysis {
  readonly scan: PageScan;
  readonly artifactLines: ReadonlyMap<number, ArtifactReason>;
  readonly tables: FoundTable[];
  readonly blocks: ClassifiedBlock[];
}
