export enum OcrChartType {
  Column = 'column',
  Bar = 'bar',
  Line = 'line',
  StackedColumn = 'stackedColumn',
  StackedBar = 'stackedBar',
  Pie = 'pie',
  Donut = 'donut',
  Area = 'area',
  /** Loose dots: the categories are the x values of the points, the series values their y values. */
  Scatter = 'scatter',
  /** Recognised as a chart, but its kind or data could not be read: keep the picture. */
  Unknown = 'unknown',
}
