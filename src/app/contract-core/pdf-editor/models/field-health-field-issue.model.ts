import type { FieldIssueKind } from '../types/field-health-field-issue-kind.types';

/** One problem found among the placed fields; `fieldIds` are the fields to reveal. */
export interface FieldIssue {
  readonly kind: FieldIssueKind;
  readonly page: number;
  readonly fieldIds: readonly string[];
}
