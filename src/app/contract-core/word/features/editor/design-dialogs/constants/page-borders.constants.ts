import type { PageBorderOffset, PageBorderSide } from '../../../../engine/page-borders';
import type { BorderScope, BorderSetting } from '../types/page-borders.types';

/** The translated name of each border setting. */
export const PAGE_BORDER_SETTING_KEYS: Record<BorderSetting, string> = {
  none: 'WORD_EDITOR_PAGE_BORDERS_SETTING_NONE',
  box: 'WORD_EDITOR_PAGE_BORDERS_SETTING_BOX',
  shadow: 'WORD_EDITOR_PAGE_BORDERS_SETTING_SHADOW',
  custom: 'WORD_EDITOR_PAGE_BORDERS_SETTING_CUSTOM',
};

/** The translated name of each choice of pages the border applies to. */
export const PAGE_BORDER_APPLY_KEYS: Record<BorderScope, string> = {
  document: 'WORD_EDITOR_PAGE_BORDERS_APPLY_DOCUMENT',
  section: 'WORD_EDITOR_PAGE_BORDERS_APPLY_SECTION',
  first: 'WORD_EDITOR_PAGE_BORDERS_APPLY_FIRST',
  notFirst: 'WORD_EDITOR_PAGE_BORDERS_APPLY_NOTFIRST',
};

/** The translated name of what the border's distance is measured from. */
export const PAGE_BORDER_FROM_KEYS: Record<PageBorderOffset, string> = {
  page: 'WORD_EDITOR_PAGE_BORDERS_FROM_PAGE',
  text: 'WORD_EDITOR_PAGE_BORDERS_FROM_TEXT',
};

/** The translated name of each line style, by its w:val. */
export const PAGE_BORDER_STYLE_KEYS: Record<string, string> = {
  single: 'WORD_EDITOR_PAGE_BORDER_STYLE_SINGLE',
  dotted: 'WORD_EDITOR_PAGE_BORDER_STYLE_DOTTED',
  dashSmallGap: 'WORD_EDITOR_PAGE_BORDER_STYLE_DASHSMALLGAP',
  dashed: 'WORD_EDITOR_PAGE_BORDER_STYLE_DASHED',
  dotDash: 'WORD_EDITOR_PAGE_BORDER_STYLE_DOTDASH',
  dotDotDash: 'WORD_EDITOR_PAGE_BORDER_STYLE_DOTDOTDASH',
  double: 'WORD_EDITOR_PAGE_BORDER_STYLE_DOUBLE',
  triple: 'WORD_EDITOR_PAGE_BORDER_STYLE_TRIPLE',
  thinThickSmallGap: 'WORD_EDITOR_PAGE_BORDER_STYLE_THINTHICKSMALLGAP',
  thickThinSmallGap: 'WORD_EDITOR_PAGE_BORDER_STYLE_THICKTHINSMALLGAP',
  thinThickThinSmallGap: 'WORD_EDITOR_PAGE_BORDER_STYLE_THINTHICKTHINSMALLGAP',
  thinThickMediumGap: 'WORD_EDITOR_PAGE_BORDER_STYLE_THINTHICKMEDIUMGAP',
  thickThinMediumGap: 'WORD_EDITOR_PAGE_BORDER_STYLE_THICKTHINMEDIUMGAP',
  thinThickLargeGap: 'WORD_EDITOR_PAGE_BORDER_STYLE_THINTHICKLARGEGAP',
  thickThinLargeGap: 'WORD_EDITOR_PAGE_BORDER_STYLE_THICKTHINLARGEGAP',
  dashDotStroked: 'WORD_EDITOR_PAGE_BORDER_STYLE_DASHDOTSTROKED',
  threeDEmboss: 'WORD_EDITOR_PAGE_BORDER_STYLE_THREEDEMBOSS',
  threeDEngrave: 'WORD_EDITOR_PAGE_BORDER_STYLE_THREEDENGRAVE',
  outset: 'WORD_EDITOR_PAGE_BORDER_STYLE_OUTSET',
  inset: 'WORD_EDITOR_PAGE_BORDER_STYLE_INSET',
  thick: 'WORD_EDITOR_PAGE_BORDER_STYLE_THICK',
};

/** The translated label of each side's margin field. */
export const PAGE_BORDER_MARGIN_KEYS: Record<PageBorderSide, string> = {
  top: 'WORD_EDITOR_PAGE_BORDERS_MARGIN_TOP',
  left: 'WORD_EDITOR_PAGE_BORDERS_MARGIN_LEFT',
  bottom: 'WORD_EDITOR_PAGE_BORDERS_MARGIN_BOTTOM',
  right: 'WORD_EDITOR_PAGE_BORDERS_MARGIN_RIGHT',
};

/** The translated name of each side's toggle on the preview. */
export const PAGE_BORDER_SIDE_KEYS: Record<PageBorderSide, string> = {
  top: 'WORD_EDITOR_PAGE_BORDERS_SIDE_TOP',
  left: 'WORD_EDITOR_PAGE_BORDERS_SIDE_LEFT',
  bottom: 'WORD_EDITOR_PAGE_BORDERS_SIDE_BOTTOM',
  right: 'WORD_EDITOR_PAGE_BORDERS_SIDE_RIGHT',
};
