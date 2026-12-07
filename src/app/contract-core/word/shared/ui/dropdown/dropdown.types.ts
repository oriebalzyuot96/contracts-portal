import { IconNameRef } from '../icon/icon-name.enum';

export interface DropdownOption<T = string> {
  value: T;
  label: string;
  /** Glyph before the label, for action lists. */
  icon?: IconNameRef;
  testId?: string;
  /** Keyboard shortcut shown at the end of the item, as Word's menus do (not on phones). */
  shortcut?: string;
}
