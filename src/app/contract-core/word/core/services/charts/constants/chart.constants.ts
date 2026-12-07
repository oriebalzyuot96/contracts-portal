import { ChartType } from '../../../../engine/chart-write';
import { TranslationKey } from '../../../i18n/translation-key';

export const CHART_TYPE_LABELS: Record<ChartType, TranslationKey> = {
  [ChartType.Column]: 'WORD_EDITOR_CHART_COLUMN',
  [ChartType.Bar]: 'WORD_EDITOR_CHART_BAR',
  [ChartType.Line]: 'WORD_EDITOR_CHART_LINE',
  [ChartType.Area]: 'WORD_EDITOR_CHART_AREA',
  [ChartType.Pie]: 'WORD_EDITOR_CHART_PIE',
  [ChartType.Doughnut]: 'WORD_EDITOR_CHART_DOUGHNUT',
  [ChartType.Scatter]: 'WORD_EDITOR_CHART_SCATTER',
};

/** The generated alternative text names at most this many series and categories, then stops. */
export const ALT_LIST_LIMIT = 6;
/** The longest alternative text the picture dialog accepts. */
export const ALT_MAX_LENGTH = 500;
