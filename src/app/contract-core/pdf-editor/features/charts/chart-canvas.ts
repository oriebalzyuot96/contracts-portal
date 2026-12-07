import type { ChartMark } from '../../types/charts-chart.types';
import { seriesColour } from './chart-palette';
import { CHART_AXIS, CHART_GRID, CHART_INK, CHART_LABEL_SIZE } from '../../constants/charts-3.constants';
import { ChartAnchor } from '../../enums/charts-chart-anchor.enum';
import { ChartMarkType } from '../../enums/charts-chart-mark-type.enum';

const ALIGN: Record<ChartAnchor, CanvasTextAlign> = {
  [ChartAnchor.Start]: 'left',
  [ChartAnchor.Middle]: 'center',
  [ChartAnchor.End]: 'right',
};
const LINE_WIDTH = 2;
const WEDGE_EDGE = '#ffffff';

/**
 * Paints the marks the way the saved file draws them, in points from the canvas origin. `family`
 * is the font of the words; they are placed by the side the mark is anchored on, not by the
 * reading direction, as the saved file places them.
 */
export function paintChart(
  g: CanvasRenderingContext2D,
  marks: readonly ChartMark[],
  palette: readonly string[],
  family: string
): void {
  g.font = `${CHART_LABEL_SIZE}px ${family}`;
  g.textBaseline = 'middle';
  for (const mark of marks) {
    switch (mark.type) {
      case ChartMarkType.Rect:
        g.fillStyle = seriesColour(mark.series, palette);
        g.fillRect(mark.x, mark.y, mark.width, mark.height);
        break;
      case ChartMarkType.Line:
        g.strokeStyle = mark.axis ? CHART_AXIS : CHART_GRID;
        g.lineWidth = mark.axis ? 1 : 0.5;
        g.beginPath();
        g.moveTo(mark.x1, mark.y1);
        g.lineTo(mark.x2, mark.y2);
        g.stroke();
        break;
      case ChartMarkType.Polyline:
        g.strokeStyle = seriesColour(mark.series, palette);
        g.lineWidth = LINE_WIDTH;
        g.lineJoin = 'round';
        g.lineCap = 'round';
        g.beginPath();
        mark.points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.stroke();
        break;
      case ChartMarkType.Wedge:
        g.fillStyle = seriesColour(mark.series, palette);
        g.strokeStyle = WEDGE_EDGE;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(
          mark.cx + mark.inner * Math.cos(mark.from),
          mark.cy + mark.inner * Math.sin(mark.from)
        );
        g.arc(mark.cx, mark.cy, mark.r, mark.from, mark.to);
        if (mark.inner > 0) g.arc(mark.cx, mark.cy, mark.inner, mark.to, mark.from, true);
        else g.lineTo(mark.cx, mark.cy);
        g.closePath();
        g.fill();
        g.stroke();
        break;
      case ChartMarkType.Label:
        g.fillStyle = CHART_INK;
        g.textAlign = ALIGN[mark.anchor];
        g.fillText(mark.text, mark.x, mark.y);
        break;
    }
  }
}
