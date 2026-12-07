/**
 * Writing a chart into a page as vector paths: bars, lines and wedges as page-content operators
 * in the page's own coordinates, sharp at any zoom and in print. Labels are text, written with the
 * text pipeline, not here.
 */
import { formatNumber, type PdfPage } from '@contract-core/pdf-library';
import { fromViewSpace } from '@contract-core/pdf-library/content';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import { hexToRgb } from '../../pdf-text-edit';
import { seriesColour } from './chart-palette';
import { CHART_AXIS, CHART_GRID } from '../../constants/charts-3.constants';
import type { ChartMark } from '../../types/charts-chart.types';
import { ChartMarkType } from '../../enums/charts-chart-mark-type.enum';

/** Segments per full turn when a wedge is drawn; fine enough that no corner shows in print. */
const ARC_STEPS = 72;
const LINE_WIDTH = 2;

const colour = (hex: string): string =>
  Object.values(hexToRgb(hex)).map(value => formatNumber(value)).join(' ');

/**
 * The operators drawing the marks in `rect` (shown-page points from the top-left corner).
 * `palette` colours the series in turn. Labels are skipped.
 */
export function chartOperators(
  page: PdfPage,
  marks: readonly ChartMark[],
  rect: PdfRect,
  palette: readonly string[]
): string[] {
  const at = (x: number, y: number): string => {
    const p = fromViewSpace(page, { x: rect.x + x, y: rect.y + y });
    return `${formatNumber(p.x)} ${formatNumber(p.y)}`;
  };
  const paint = (series: number): string => colour(seriesColour(series, palette));
  const ops: string[] = [];
  for (const mark of marks) {
    switch (mark.type) {
      case ChartMarkType.Rect:
        if (mark.width > 0 && mark.height > 0) {
          ops.push(
            'q',
            `${paint(mark.series)} rg`,
            `${at(mark.x, mark.y)} m`,
            `${at(mark.x + mark.width, mark.y)} l`,
            `${at(mark.x + mark.width, mark.y + mark.height)} l`,
            `${at(mark.x, mark.y + mark.height)} l`,
            'h f',
            'Q'
          );
        }
        break;
      case ChartMarkType.Line:
        ops.push(
          'q',
          `${colour(mark.axis ? CHART_AXIS : CHART_GRID)} RG`,
          `${formatNumber(mark.axis ? 1 : 0.5)} w`,
          `${at(mark.x1, mark.y1)} m`,
          `${at(mark.x2, mark.y2)} l`,
          'S',
          'Q'
        );
        break;
      case ChartMarkType.Polyline:
        if (mark.points.length) {
          ops.push('q', `${paint(mark.series)} RG`, `${formatNumber(LINE_WIDTH)} w`, '1 J 1 j');
          mark.points.forEach(([x, y], i) => ops.push(`${at(x, y)} ${i ? 'l' : 'm'}`));
          ops.push('S', 'Q');
        }
        break;
      case ChartMarkType.Wedge: {
        const steps = Math.max(2, Math.ceil(((mark.to - mark.from) / (Math.PI * 2)) * ARC_STEPS));
        const point = (radius: number, angle: number): string =>
          at(mark.cx + radius * Math.cos(angle), mark.cy + radius * Math.sin(angle));
        const angleAt = (i: number): number => mark.from + ((mark.to - mark.from) * i) / steps;
        ops.push('q', `${paint(mark.series)} rg`, '1 1 1 RG', '1 w');
        ops.push(`${point(mark.inner, mark.from)} m`);
        for (let i = 0; i <= steps; i++) ops.push(`${point(mark.r, angleAt(i))} l`);
        if (mark.inner > 0) {
          for (let i = steps; i >= 0; i--) ops.push(`${point(mark.inner, angleAt(i))} l`);
        } else {
          ops.push(`${point(0, 0)} l`);
        }
        ops.push('h B', 'Q');
        break;
      }
      default:
        break;
    }
  }
  return ops;
}

/** Draws the chart into the page's content as vector paths. */
export function writeChart(
  page: PdfPage,
  marks: readonly ChartMark[],
  rect: PdfRect,
  palette: readonly string[]
): void {
  const ops = chartOperators(page, marks, rect, palette);
  if (ops.length) page.pushOperators(...ops);
}
