import type { PdfRect } from '../models/geometry-pdf-rect.model';
import type { OverlayText } from './text-replace.types';
import type { ChartAnchor } from '../enums/charts-chart-anchor.enum';
import type { ChartKind } from '../enums/charts-chart-kind.enum';
import type { ChartMarkType } from '../enums/charts-chart-mark-type.enum';

export interface ChartSeries {
  readonly name: string;
  readonly values: readonly number[];
}

/** The data of a chart: one value per category in every series. */
export interface ChartData {
  readonly kind: ChartKind;
  readonly categories: readonly string[];
  readonly series: readonly ChartSeries[];
  /** Bars of the series sit on top of each other in one column per category. */
  readonly stacked?: boolean;
}

export interface ChartBox {
  readonly width: number;
  readonly height: number;
}

/** One thing to draw, in points from the chart's top-left corner. `series` picks its palette colour. */
export type ChartMark =
  | {
      readonly type: ChartMarkType.Rect;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly series: number;
    }
  | {
      readonly type: ChartMarkType.Line;
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly axis: boolean;
    }
  | {
      readonly type: ChartMarkType.Polyline;
      readonly points: readonly (readonly [number, number])[];
      readonly series: number;
    }
  | {
      readonly type: ChartMarkType.Wedge;
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly inner: number;
      readonly from: number;
      readonly to: number;
      readonly series: number;
    }
  | {
      readonly type: ChartMarkType.Label;
      readonly text: string;
      readonly x: number;
      readonly y: number;
      readonly anchor: ChartAnchor;
    };

/** A chart written into a page: its marks in `rect` (shown-page points), coloured by `palette`; `label` carries the font of its words. */
export interface ChartOverlay {
  readonly marks: readonly ChartMark[];
  readonly rect: PdfRect;
  readonly palette: readonly string[];
  readonly label: OverlayText;
}

/** Width of a text in points at a size, read in the direction given. */
export type LabelMeasure = (text: string, size: number, rtl: boolean) => number;
