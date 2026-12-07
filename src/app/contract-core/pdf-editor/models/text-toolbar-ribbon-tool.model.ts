import type { RibbonToolId } from '../types/text-toolbar-ribbon-tool-id.types';
import type { RibbonGroupId } from '../types/text-toolbar-ribbon-group-id.types';
import type { RibbonMenu } from '../types/text-toolbar-ribbon-menu.types';

export interface RibbonTool {
  id: RibbonToolId;
  group: RibbonGroupId;
  testId: string;
  icon: string;
  label: string;
  hint: string;
  /** Text shown after the hint, such as a shortcut. */
  keys?: string;
  menu?: RibbonMenu;
  /** Opens the file picker for a picture. */
  file?: boolean;
  disabled: boolean;
  pressed?: boolean;
  /** Recording: dictation is listening. */
  live?: boolean;
  badge?: number;
  /** Mousedown keeps the caret in the box, for tools that type into it. */
  keepCaret?: boolean;
  /** Never shows a label, even when there is room. */
  iconOnly?: boolean;
}
