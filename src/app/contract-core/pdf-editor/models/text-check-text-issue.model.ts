import type { PageTextLine } from './text-edit-page-text-line.model';
import type { TextIssueKind } from '../types/text-check-text-issue-kind.types';

/** One problem on one line: where it is in the line's text, and the corrected line when there is one. */
export interface TextIssue {
  readonly id: string;
  readonly kind: TextIssueKind;
  readonly page: number;
  readonly line: PageTextLine;
  readonly start: number;
  readonly end: number;
  /** The whole line corrected, or null when only a person can tell how to fix it. */
  readonly fixed: string | null;
}
