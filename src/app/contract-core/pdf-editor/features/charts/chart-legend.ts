import type { ChartData, ChartMark } from '../../types/charts-chart.types';
import { ChartAnchor } from '../../enums/charts-chart-anchor.enum';
import { ChartKind } from '../../enums/charts-chart-kind.enum';
import { ChartMarkType } from '../../enums/charts-chart-mark-type.enum';

const SWATCH = 9;
const GAP = 4;
const ITEM_GAP = 14;
const ROW_HEIGHT = 14;
const EDGE = 6;
const GLYPH_WIDTH = 5.5;

/** The names a legend shows: the slices of a pie, or the series when there are several. */
export function legendNames(data: ChartData): string[] {
  if (data.kind === ChartKind.Pie || data.kind === ChartKind.Donut) return [...data.categories];
  return data.series.length > 1 ? data.series.map(s => s.name) : [];
}

const itemWidth = (name: string): number => SWATCH + GAP + name.length * GLYPH_WIDTH;

/** The names split into rows that fit the width. */
function rowsOf(names: readonly string[], width: number): number[][] {
  const rows: number[][] = [[]];
  let used = 0;
  names.forEach((name, index) => {
    const row = rows.at(-1)!;
    const needed = itemWidth(name) + (row.length ? ITEM_GAP : 0);
    if (row.length && used + needed > width - EDGE * 2) {
      rows.push([index]);
      used = itemWidth(name);
    } else {
      row.push(index);
      used += needed;
    }
  });
  return rows;
}

/** The room a legend takes at the bottom of a chart, in points; none when it shows nothing. */
export function legendHeight(names: readonly string[], width: number): number {
  return names.length ? rowsOf(names, width).length * ROW_HEIGHT + EDGE : 0;
}

/**
 * The legend as marks: a colour square and a name for each entry, in rows centred along the
 * bottom edge. In right-to-left the rows read from the right, with the square on the right.
 * `series` of a square is the entry's index, so it takes the colour of its bar, line or slice.
 */
export function layoutLegend(
  names: readonly string[],
  size: { readonly width: number; readonly height: number },
  rtl: boolean
): ChartMark[] {
  const rows = rowsOf(names, size.width);
  const top = size.height - rows.length * ROW_HEIGHT - EDGE / 2;
  const marks: ChartMark[] = [];
  rows.forEach((row, rowIndex) => {
    const total = row.reduce((sum, i) => sum + itemWidth(names[i]), 0) + ITEM_GAP * (row.length - 1);
    const middle = top + rowIndex * ROW_HEIGHT + ROW_HEIGHT / 2;
    let cursor = Math.max(EDGE, (size.width - total) / 2);
    for (const index of row) {
      const width = itemWidth(names[index]);
      const swatchX = rtl ? size.width - cursor - SWATCH : cursor;
      marks.push({
        type: ChartMarkType.Rect,
        x: swatchX,
        y: middle - SWATCH / 2,
        width: SWATCH,
        height: SWATCH,
        series: index,
      });
      marks.push({
        type: ChartMarkType.Label,
        text: names[index],
        x: rtl ? swatchX - GAP : swatchX + SWATCH + GAP,
        y: middle,
        anchor: rtl ? ChartAnchor.End : ChartAnchor.Start,
      });
      cursor += width + ITEM_GAP;
    }
  });
  return marks;
}
