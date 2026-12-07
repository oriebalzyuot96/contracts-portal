import type { ActiveContentKind } from '../enums/interactive-active-content-kind.enum';

export interface ActiveContentFinding {
  kind: ActiveContentKind;
  /** Where it sits, e.g. `catalog /OpenAction` or `page 2 annotation 3 /A`. */
  location: string;
  /** The action type (/S) when the finding is an action. */
  action?: string;
  /** The URI, script name or file the action points at, shortened. */
  detail?: string;
}
