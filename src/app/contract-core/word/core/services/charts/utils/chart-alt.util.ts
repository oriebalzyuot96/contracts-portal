import type { ChartTable } from '../../../../engine/chart-write';
import type { TranslationKey } from '../../../i18n/translation-key';
import type { TranslationParams } from '../../i18n/types/i18n.types';
import { ALT_LIST_LIMIT, ALT_MAX_LENGTH, CHART_TYPE_LABELS } from '../constants/chart.constants';

type Translate = (key: TranslationKey, params?: TranslationParams) => string;

const list = (names: string[]): string => {
  const shown = names.map(n => n.trim()).filter(Boolean);
  const head = shown.slice(0, ALT_LIST_LIMIT).join(', ');
  return shown.length > ALT_LIST_LIMIT ? `${head}…` : head;
};

/** What a screen reader says for a chart: its type and title, then the series and categories it plots. */
export function chartAltText(table: ChartTable, t: Translate): string {
  const title = table.title.trim();
  const params = {
    type: t(CHART_TYPE_LABELS[table.type]),
    ...(title ? { title } : {}),
    series: list(table.series.map(s => s.name)),
    categories: list(table.categories),
  };
  const text = t(title ? 'WORD_EDITOR_CHART_ALT_TITLED' : 'WORD_EDITOR_CHART_ALT', params);
  return text.length > ALT_MAX_LENGTH ? text.slice(0, ALT_MAX_LENGTH - 1) + '…' : text;
}
