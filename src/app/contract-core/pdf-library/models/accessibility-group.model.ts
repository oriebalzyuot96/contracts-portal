import type { PlannedElement } from '../types/accessibility-autotag.types';
import { ArtifactReason } from '../enums/accessibility-autotag-report.enum';

export interface Group {
  readonly start: number;
  end: number;
  readonly owner: PlannedElement | null;
  readonly reason: ArtifactReason | null;
  readonly atoms: number[];
}
