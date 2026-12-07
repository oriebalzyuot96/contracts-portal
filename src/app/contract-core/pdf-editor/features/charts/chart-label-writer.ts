/**
 * A chart's axis numbers and category names as real text on the page, so they can be selected,
 * searched and read out. The shapes are drawn by the vector writer; this writes only the words.
 */
import type { PdfPage } from '@contract-core/pdf-library';
import { TextDirection } from '@contract-core/pdf-library/fonts/truetype';
import { TextAlign } from '../../enums/text-align.enum';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import { textDirection } from '../../pdf-text-edit';
import { writeOverlayText } from '../text-replace/overlay-text-writer';
import { type OverlayFace } from '../../models/text-replace-overlay-face.model';
import type { OverlayText } from '../../types/text-replace.types';
import type { ChartMark } from '../../types/charts-chart.types';
import { ChartAnchor } from '../../enums/charts-chart-anchor.enum';
import { ChartMarkType } from '../../enums/charts-chart-mark-type.enum';
import type { LabelMeasure } from '../../types/charts-chart.types';

/**
 * One text per label mark, placed so the words sit on the mark: starting at it, ending at it or
 * centred on it, and centred on its height. `template` carries the font, size and colour.
 */
export function chartLabelTexts(
  marks: readonly ChartMark[],
  rect: PdfRect,
  template: OverlayText,
  measure: LabelMeasure
): OverlayText[] {
  const lineBox = template.size * template.lineHeight;
  const texts: OverlayText[] = [];
  for (const mark of marks) {
    if (mark.type !== ChartMarkType.Label || !mark.text.trim()) continue;
    const rtl = textDirection(mark.text) === 'rtl';
    const width = Math.max(1, measure(mark.text, template.size, rtl));
    const left =
      mark.anchor === ChartAnchor.Middle
        ? mark.x - width / 2
        : mark.anchor === ChartAnchor.End
          ? mark.x - width
          : mark.x;
    texts.push({
      ...template,
      text: mark.text,
      rtl,
      align: TextAlign.Start,
      indent: 0,
      rect: {
        x: rect.x + left,
        y: rect.y + mark.y - lineBox / 2,
        width,
        height: lineBox,
      },
    });
  }
  return texts;
}

/** Writes the chart's labels into the page; the number of labels drawn. */
export function writeChartLabels(
  page: PdfPage,
  face: OverlayFace,
  marks: readonly ChartMark[],
  rect: PdfRect,
  template: OverlayText
): number {
  const measure: LabelMeasure = (text, size, rtl) =>
    face.widthOfTextAtSize(text, size, {
      direction: rtl ? TextDirection.Rtl : TextDirection.Ltr,
    });
  let written = 0;
  for (const text of chartLabelTexts(marks, rect, template, measure)) {
    if (writeOverlayText(page, face, text)) written++;
  }
  return written;
}
