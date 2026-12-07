import { IconNameRef } from '../icon/icon-name.enum';

export interface SegmentOption<T = string> {
  value: T;
  label: string;
  icon?: IconNameRef;
  /** Shows only the icon; the label becomes the accessible name. */
  iconOnly?: boolean;
  testId?: string;
  disabled?: boolean;
  /** Language of the label, when it differs from the page. */
  lang?: string;
}
