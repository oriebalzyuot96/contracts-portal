import { AreaChartDetector } from '../detectors/area-chart.detector';
import { BarChartDetector } from '../detectors/bar-chart.detector';
import { HorizontalBarChartDetector } from '../detectors/horizontal-bar-chart.detector';
import { LineChartDetector } from '../detectors/line-chart.detector';
import { PieChartDetector } from '../detectors/pie-chart.detector';
import { RuledTableDetector } from '../detectors/ruled-table.detector';
import { ScatterChartDetector } from '../detectors/scatter-chart.detector';
import { ShapeDetector } from '../detectors/shape.detector';
import { TextTableDetector } from '../detectors/text-table.detector';
import { OcrLayoutAnalyzer } from '../services/ocr-layout-analyzer.service';

/** The analyzer with every built-in strategy, in the order they are tried. */
export function defaultLayoutAnalyzer(): OcrLayoutAnalyzer {
  return new OcrLayoutAnalyzer({
    tables: [new RuledTableDetector(), new TextTableDetector()],
    charts: [
      new PieChartDetector(),
      new BarChartDetector(),
      new HorizontalBarChartDetector(),
      new AreaChartDetector(),
      new LineChartDetector(),
      new ScatterChartDetector(),
    ],
    shapes: [new ShapeDetector()],
  });
}
