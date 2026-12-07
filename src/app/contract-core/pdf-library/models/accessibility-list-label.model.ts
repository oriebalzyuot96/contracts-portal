import { ListLabelKind } from '../enums/accessibility-list-label-kind.enum';

export interface ListLabel {
  /** Characters of the label, the spaces after it included. */
  readonly length: number;
  readonly kind: ListLabelKind;
}
