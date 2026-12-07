import { RibbonTab } from '../enums/ribbon-tab.enum';
import type { RibbonGroupId } from '../types/text-toolbar-ribbon-group-id.types';

export const RIBBON_TABS: readonly { key: RibbonTab; label: string }[] = [
  { key: RibbonTab.Text, label: 'PDF_EDITOR_RIBBON_TAB_TEXT' },
  { key: RibbonTab.Insert, label: 'PDF_EDITOR_RIBBON_TAB_INSERT' },
  { key: RibbonTab.Draw, label: 'PDF_EDITOR_RIBBON_TAB_DRAW' },
  { key: RibbonTab.Review, label: 'PDF_EDITOR_RIBBON_TAB_REVIEW' },
  { key: RibbonTab.Page, label: 'PDF_EDITOR_RIBBON_TAB_PAGE' },
];

export const RIBBON_GROUP_LABELS: Record<RibbonGroupId, string> = {
  history: 'PDF_EDITOR_RIBBON_GROUP_HISTORY',
  find: 'PDF_EDITOR_RIBBON_GROUP_FIND',
  insertText: 'PDF_EDITOR_RIBBON_GROUP_INSERT_TEXT',
  objects: 'PDF_EDITOR_RIBBON_GROUP_OBJECTS',
  links: 'PDF_EDITOR_RIBBON_GROUP_LINKS',
  marks: 'PDF_EDITOR_RIBBON_GROUP_MARKS',
  ink: 'PDF_EDITOR_RIBBON_GROUP_INK',
  proofing: 'PDF_EDITOR_RIBBON_GROUP_PROOFING',
  writing: 'PDF_EDITOR_RIBBON_GROUP_WRITING',
  voice: 'PDF_EDITOR_RIBBON_GROUP_VOICE',
  pages: 'PDF_EDITOR_RIBBON_GROUP_PAGES',
  pageContent: 'PDF_EDITOR_RIBBON_GROUP_PAGE_CONTENT',
  navigation: 'PDF_EDITOR_RIBBON_GROUP_NAVIGATION',
};
