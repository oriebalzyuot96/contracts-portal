import { TextAlign } from '../../enums/text-align.enum';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import { hexToRgb, textDirection } from '../../pdf-text-edit';
import { OverlayTextMode } from '../../enums/text-replace-overlay-text-mode.enum';
import { standardFontFor } from '../text-replace/text-replace.plan';
import { layoutChart } from './chart-layout';
import { legendNames } from './chart-legend';
import { CHART_INK, CHART_LABEL_SIZE, CHART_PALETTE } from '../../constants/charts-3.constants';
import type { ChartData, ChartOverlay } from '../../types/charts-chart.types';
import { CHART_TEXT_STYLE } from '../../constants/charts-2.constants';
const NO_FONT = new Uint8Array(0);
/** Every word and digit the chart writes, to choose a font that has them all. */
export function chartWords(data: ChartData): string {
  return [...data.categories, ...legendNames(data), '0123456789.'].join(' ');
}

/** A chart whose category names read right to left runs its categories from the right. */
export function chartIsRtl(data: ChartData): boolean {
  return textDirection(data.categories.join(' ')) === 'rtl';
}

/** Whether the chart's words need an embedded font; Latin words use a standard PDF font. */
export function chartNeedsFont(data: ChartData): boolean {
  return !standardFontFor(CHART_TEXT_STYLE, chartWords(data));
}

/** The chart as the page should hold it, in `rect`; `font` is the embedded font for words a standard font lacks. */
export function chartOverlay(data: ChartData, rect: PdfRect, font: Uint8Array | null): ChartOverlay {
  const standardFont = standardFontFor(CHART_TEXT_STYLE, chartWords(data));
  return {
    marks: layoutChart(data, rect, chartIsRtl(data)),
    rect,
    palette: CHART_PALETTE,
    label: {
      mode: OverlayTextMode.Visible,
      font: font ?? NO_FONT,
      ...(standardFont ? { standardFont } : {}),
      text: '',
      rect,
      size: CHART_LABEL_SIZE,
      lineHeight: CHART_TEXT_STYLE.lineHeight,
      color: hexToRgb(CHART_INK),
      rtl: false,
      align: TextAlign.Start,
      indent: 0,
    },
  };
}
