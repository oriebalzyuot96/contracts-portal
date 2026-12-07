import type { FieldsListPage } from './fields-list-page.model';

export interface FieldsListGroup {
  readonly key: string;
  /** The recipient's name; null for fields of no listed recipient. */
  readonly name: string | null;
  readonly color: string | null;
  readonly count: number;
  readonly required: number;
  readonly pages: readonly FieldsListPage[];
}
