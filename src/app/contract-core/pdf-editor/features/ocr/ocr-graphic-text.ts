import type { OcrBox } from '../../../ocr/models/ocr-box.model';
import type { OcrLine } from '../../../ocr/models/ocr-line.model';
import type { OcrPageResult } from '../../../ocr/models/ocr-page-result.model';
import type { OcrWord } from '../../../ocr/models/ocr-word.model';
import { parseAxisNumber } from '../../../ocr/utils/ocr-axis-scale.util';
import { grow, union } from '../../../ocr/utils/ocr-box.util';
import { OcrDirection } from '../../../ocr/enums/ocr-direction.enum';
import {
  CHART_TEXT_ZONE_LINES,
  DIGITS_ONLY,
  GLUED_DIGIT,
  GRAPHIC_MARK_CONFIDENCE,
  GRAPHIC_MARK_MAX_LENGTH,
  MARK_ONLY,
  WEDGE_REACH_LINES,
} from '../../constants/ocr-graphic-text.constants';
import type { OcrGraphicArea } from '../../models/ocr-graphic-area.model';

const touches = (a: OcrBox, b: OcrBox): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function medianHeight(lines: readonly OcrLine[]): number {
  const heights = lines.map(line => line.box.height).sort((a, b) => a - b);
  return heights[heights.length >> 1] ?? 0;
}

/** A mark of the drawing: a bullet or symbol, and for a pie also a one or two character number or a short doubtful word. */
function isMark(word: OcrWord, wedges: boolean): boolean {
  const text = word.text.trim();
  if (MARK_ONLY.test(text)) return true;
  if (!wedges || text.length > GRAPHIC_MARK_MAX_LENGTH) return false;
  return DIGITS_ONLY.test(text) || word.confidence < GRAPHIC_MARK_CONFIDENCE;
}

function cleanedWord(word: OcrWord, wedges: boolean): OcrWord {
  const glued = wedges ? GLUED_DIGIT.exec(word.text) : null;
  return glued ? { ...word, text: glued[1] } : word;
}

/**
 * Takes the marks a chart's drawing left in the text read around it. On a line that touches a chart,
 * symbol-only words (bullets) are dropped; around a pie or donut also the wedge numbers (one or two
 * digits, or a short doubtful word) and a digit stuck to the end of a word ("Share3"). A pie's
 * numbers can sit just outside it, so its area is widened by a line and a half. The line is rebuilt
 * from the words that remain; one left with no words is dropped. The data labels of a bar chart
 * (numbers above the bars) are real text and stay. A line away from every chart is returned as it
 * is. O(lines x charts + words).
 */
export function withoutGraphicMarks(result: OcrPageResult, charts: readonly OcrGraphicArea[]): OcrPageResult {
  if (!charts.length) return result;
  const reach = medianHeight(result.lines) * WEDGE_REACH_LINES;
  const lines: OcrLine[] = [];
  for (const line of result.lines) {
    const near = charts.find(chart => touches(line.box, chart.wedges ? grow(chart.box, reach) : chart.box));
    if (!near) {
      lines.push(line);
      continue;
    }
    const words = line.words.filter(word => !isMark(word, near.wedges)).map(word => cleanedWord(word, near.wedges));
    if (!words.length) continue;
    const changed = words.length !== line.words.length || words.some((word, index) => word !== line.words[index]);
    lines.push(
      changed
        ? { ...line, words, text: words.map(word => word.text).join(' '), box: union(words.map(word => word.box)), confidence: Math.min(...words.map(word => word.confidence)) }
        : line
    );
  }
  return { ...result, lines };
}

/**
 * Puts the text around a bar or line chart in the order a person reads it: the data labels above
 * the bars from the first bar to the last (they sit at different heights, so reading top to bottom
 * would mix them up), then the rows below the bars (category names, axis title), each row from the
 * first bar to the last. "First" is the left for a left-to-right page and the right for a
 * right-to-left one. The group takes the place of its first line. O(lines log lines).
 */
export function inChartOrder(result: OcrPageResult, charts: readonly OcrGraphicArea[]): OcrPageResult {
  const bars = charts.filter(chart => !chart.wedges);
  if (!bars.length) return result;
  const rightToLeft = result.direction === OcrDirection.RightToLeft;
  const zone = medianHeight(result.lines) * CHART_TEXT_ZONE_LINES;
  const byX = (a: OcrLine, b: OcrLine) => (rightToLeft ? b.box.x + b.box.width - (a.box.x + a.box.width) : a.box.x - b.box.x);
  let lines = result.lines.slice();
  for (const chart of bars) {
    const baseline = chart.box.y + chart.box.height - 2;
    const area = { x: chart.box.x - zone, y: chart.box.y - zone, width: chart.box.width + 2 * zone, height: chart.box.height + 2 * zone };
    const near = lines.filter(line => {
      const centreX = line.box.x + line.box.width / 2;
      const centreY = line.box.y + line.box.height / 2;
      const inside = centreX >= area.x && centreX <= area.x + area.width && centreY >= area.y && centreY <= area.y + area.height;
      return inside && (line.box.y >= baseline || parseAxisNumber(line.text) !== null);
    });
    if (near.length < 2) continue;
    const above = near.filter(line => line.box.y < baseline).sort(byX);
    const below = near
      .filter(line => line.box.y >= baseline)
      .sort((a, b) => a.box.y + a.box.height / 2 - (b.box.y + b.box.height / 2));
    const rows: OcrLine[][] = [];
    for (const line of below) {
      const row = rows[rows.length - 1];
      if (row && Math.abs(row[0].box.y + row[0].box.height / 2 - (line.box.y + line.box.height / 2)) <= line.box.height / 2) row.push(line);
      else rows.push([line]);
    }
    const ordered = [...above, ...rows.flatMap(row => row.sort(byX))];
    const first = lines.findIndex(line => near.includes(line));
    const rest = lines.filter(line => !near.includes(line));
    const insertAt = lines.slice(0, first).filter(line => !near.includes(line)).length;
    lines = [...rest.slice(0, insertAt), ...ordered, ...rest.slice(insertAt)];
  }
  return { ...result, lines };
}
