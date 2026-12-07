import { TranslationKey } from '../../../../core/i18n/translation-key';
import { ToolbarTab } from '../enums/toolbar-tab.enum';

export const TOOLBAR_TABS: readonly { tab: ToolbarTab; label: TranslationKey }[] = [
  { tab: ToolbarTab.Home, label: 'WORD_EDITOR_TB_TAB_HOME' },
  { tab: ToolbarTab.Insert, label: 'WORD_EDITOR_INSERT_MENU' },
  { tab: ToolbarTab.Layout, label: 'WORD_EDITOR_TB_TAB_LAYOUT' },
  { tab: ToolbarTab.Tools, label: 'WORD_EDITOR_TB_GROUP_TOOLS' },
];
