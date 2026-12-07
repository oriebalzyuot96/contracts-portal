import type { OcrBox } from '../../../ocr/models/ocr-box.model';
import type { OcrTable } from '../../../ocr/models/ocr-table.model';
import { colourHex } from '../../../ocr/utils/ocr-colour.util';
import {
  TABLE_ARABIC_LETTER,
  TABLE_CELL_PADDING,
  TABLE_COVER_MARGIN,
  TABLE_LATIN_LETTER,
  TABLE_LINE_HEIGHT,
  TABLE_PAPER_COLOUR,
  TABLE_RULE_COLOUR,
  TABLE_RULE_MAX_WIDTH,
  TABLE_RULE_MIN_WIDTH,
  TABLE_RULE_PIXELS,
  TABLE_TEXT_COLOUR,
  TABLE_TEXT_MAX_SIZE,
  TABLE_TEXT_MIN_SIZE,
  TABLE_TEXT_RATIO,
  TABLE_VERTICAL_TURN,
} from '../../constants/ocr-table-overlay.constants';
import { ShapeType } from '../../enums/shape-type.enum';
import { TextAlign } from '../../enums/text-align.enum';
import { OverlayTextMode } from '../../enums/text-replace-overlay-text-mode.enum';
import type { OcrPageSize } from '../../models/ocr-page-size.model';
import type { ShapeStyle } from '@contract-core/pdf-editor/models/objects-shape-style.model';
import type { PageOverlay } from '@contract-core/pdf-editor/models/page-ops-page-overlay.model';

/**
 * Keys "edge:segment" of the rules a merged cell runs across, which must not be drawn.
 * O(sum of the areas of the merged cells).
 */
function blockedRules(table: OcrTable): { horizontal: Set<string>; vertical: Set<string> } {
  const horizontal = new Set<string>();
  const vertical = new Set<string>();
  for (const cell of table.cells) {
    for (let edge = cell.row + 1; edge < cell.row + cell.rowSpan; edge++) {
      for (let seg = cell.col; seg < cell.col + cell.colSpan; seg++) horizontal.add(`${edge}:${seg}`);
    }
    for (let edge = cell.col + 1; edge < cell.col + cell.colSpan; edge++) {
      for (let seg = cell.row; seg < cell.row + cell.rowSpan; seg++) vertical.add(`${edge}:${seg}`);
    }
  }
  return { horizontal, vertical };
}

/**
 * The stretches of one rule that stay drawn, as [first, last) segment numbers; neighbouring open
 * segments join into one stretch. O(segments).
 */
function openRuns(edge: number, segments: number, blocked: ReadonlySet<string>): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  for (let seg = 0; seg <= segments; seg++) {
    const open = seg < segments && !blocked.has(`${edge}:${seg}`);
    if (open && start < 0) start = seg;
    if (!open && start >= 0) {
      runs.push([start, seg]);
      start = -1;
    }
  }
  return runs;
}

/** One rule from `from` to `to` along its length, at `across` on the other axis, in page points. */
function ruleItem(page: number, from: number, to: number, across: number, vertical: boolean, width: number, colour: string): PageOverlay {
  const length = to - from;
  const style: ShapeStyle = {
    type: ShapeType.Line,
    fill: null,
    stroke: colour,
    strokeWidth: width,
    dashed: false,
    rotation: vertical ? TABLE_VERTICAL_TURN : undefined,
  };
  const middle = (from + to) / 2;
  const rect = vertical
    ? { x: across - length / 2, y: middle - width / 2, width: length, height: width }
    : { x: from, y: across - width / 2, width: length, height: width };
  return { page, cover: null, image: null, vector: { style, rect } };
}

function textRightToLeft(text: string, fallback: boolean): boolean {
  if (TABLE_ARABIC_LETTER.test(text)) return true;
  return TABLE_LATIN_LETTER.test(text) ? false : fallback;
}

function cellItem(page: number, box: OcrBox, text: string, scale: number, font: Uint8Array, rightToLeft: boolean): PageOverlay {
  const rtl = textRightToLeft(text, rightToLeft);
  const rect = {
    x: box.x * scale + TABLE_CELL_PADDING,
    y: box.y * scale + TABLE_CELL_PADDING,
    width: Math.max(1, box.width * scale - 2 * TABLE_CELL_PADDING),
    height: Math.max(1, box.height * scale - 2 * TABLE_CELL_PADDING),
  };
  const size = Math.min(TABLE_TEXT_MAX_SIZE, Math.max(TABLE_TEXT_MIN_SIZE, rect.height * TABLE_TEXT_RATIO));
  return {
    page,
    cover: null,
    image: null,
    text: {
      mode: OverlayTextMode.Visible,
      font,
      text,
      rect,
      size,
      lineHeight: TABLE_LINE_HEIGHT,
      color: TABLE_TEXT_COLOUR,
      rtl,
      align: TextAlign.Start,
      indent: 0,
      wrap: true,
    },
  };
}

/**
 * A recognised table drawn again as vector rules with real, visible words in every cell: one item
 * covering the scan with paper colour, then the rules (no rule runs through a merged cell), then one
 * text item per non-empty cell. `cellText` maps "row:col" to the words of a cell; the scale is page
 * points per picture pixel. O(cells + rules * segments).
 */
export function ocrTableOverlays(
  page: number,
  table: OcrTable,
  cellText: ReadonlyMap<string, string>,
  size: OcrPageSize,
  pictureWidth: number,
  font: Uint8Array,
  rightToLeft: boolean
): PageOverlay[] {
  const rows = table.rowEdges.length - 1;
  const cols = table.colEdges.length - 1;
  if (rows < 1 || cols < 1) return [];
  const scale = size.width / pictureWidth;
  const ruleWidth = Math.min(TABLE_RULE_MAX_WIDTH, Math.max(TABLE_RULE_MIN_WIDTH, (table.rule?.width ?? TABLE_RULE_PIXELS) * scale));
  const ruleColour = table.rule ? colourHex(table.rule.colour) : TABLE_RULE_COLOUR;
  const cover = {
    x: table.box.x * scale - TABLE_COVER_MARGIN,
    y: table.box.y * scale - TABLE_COVER_MARGIN,
    width: table.box.width * scale + 2 * TABLE_COVER_MARGIN,
    height: table.box.height * scale + 2 * TABLE_COVER_MARGIN,
    color: TABLE_PAPER_COLOUR,
  };
  const items: PageOverlay[] = [{ page, cover, image: null }];
  for (const cell of table.cells) {
    if (cell.fill === undefined) continue;
    const [r, g, b] = [(cell.fill >> 16) & 255, (cell.fill >> 8) & 255, cell.fill & 255].map(channel => channel / 255);
    items.push({
      page,
      cover: { x: cell.box.x * scale, y: cell.box.y * scale, width: cell.box.width * scale, height: cell.box.height * scale, color: { r, g, b } },
      image: null,
    });
  }
  const blocked = blockedRules(table);
  const xs = table.colEdges.map(edge => edge * scale);
  const ys = table.rowEdges.map(edge => edge * scale);
  for (let edge = 0; edge <= rows; edge++) {
    for (const [first, last] of openRuns(edge, cols, blocked.horizontal)) {
      items.push(ruleItem(page, xs[first], xs[last], ys[edge], false, ruleWidth, ruleColour));
    }
  }
  for (let edge = 0; edge <= cols; edge++) {
    for (const [first, last] of openRuns(edge, rows, blocked.vertical)) {
      items.push(ruleItem(page, ys[first], ys[last], xs[edge], true, ruleWidth, ruleColour));
    }
  }
  for (const cell of table.cells) {
    const text = cellText.get(`${cell.row}:${cell.col}`)?.trim();
    if (text) items.push(cellItem(page, cell.box, text, scale, font, rightToLeft));
  }
  return items;
}
