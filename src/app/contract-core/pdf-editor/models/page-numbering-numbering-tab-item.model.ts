import { NumberingTab } from '../enums/page-numbering-numbering-tab.enum';

export interface NumberingTabItem {
  readonly id: NumberingTab;
  readonly labelKey: string;
  readonly icon: string;
}
