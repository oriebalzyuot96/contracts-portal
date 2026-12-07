import { DEFAULT_TEXT_STYLE } from './text-edit.constants';
import { type TextStyle } from '../models/text-edit-text-style.model';
import { CHART_INK, CHART_LABEL_SIZE } from './charts-3.constants';

/** The look of a chart's words, which picks the font they are written in. */
export const CHART_TEXT_STYLE: TextStyle = {
  ...DEFAULT_TEXT_STYLE,
  size: CHART_LABEL_SIZE,
  lineHeight: 1.2,
  color: CHART_INK,
};

/** The size a new chart is placed at, in points. */
export const CHART_DEFAULT_SIZE = { width: 360, height: 230 } as const;
