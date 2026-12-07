/**
 * Content added over the drawn pages: a watermark across each page, and the comments written in a
 * column beside it. Both are artifacts in layout pixels (y downwards), shaped by the bundled faces.
 */
import { formatNumber, type PdfPage } from '@contract-core/pdf-library';
import { OVERLAY_FAMILY } from './font-map';
import type { FontSet } from './font-set';
import { textRunOps } from './glyphs';
import type { ExportComment, PdfWatermark } from './pdf-text-export.types';

const n = (v: number) => formatNumber(Math.round(v * 1000) / 1000);
const PT = 0.75;
/** Width in layout pixels of the column added beside a page for its comments. */
export const MARGIN_COLUMN_PX = 230;
const COMMENT_SIZE = 10;
const COMMENT_LEAD = 14;
const COMMENT_GAP = 8;
const ARABIC = /[֐-ࣿ]/;
const AUTHOR_COLOR = '#444444';
const TEXT_COLOR = '#000000';

export const isRtlText = (text: string) => ARABIC.test(text);

interface LineSpec {
  text: string;
  x: number;
  baseline: number;
  size: number;
  color: string;
  bold: boolean;
}

function lineOps(page: PdfPage, fonts: FontSet, spec: LineSpec): { ops: string; width: number } {
  const pick = fonts.pick(OVERLAY_FAMILY, spec.bold, spec.text);
  const resource = page.addResource('Font', 'F', pick.font.ref).asString();
  const rtl = isRtlText(spec.text);
  const width = pick.font.widthOfTextAtSize(spec.text, spec.size);
  const { ops } = textRunOps({
    font: pick.font,
    resource,
    text: spec.text,
    rtl,
    size: spec.size,
    x: spec.x,
    baseline: spec.baseline,
    width: 0,
    letterSpacing: 0,
    wordSpacing: 0,
    italic: false,
    color: spec.color,
  });
  return { ops, width };
}

function overlay(heightPx: number, body: string[], kind: string): string {
  return [
    `/Artifact <</Type /${kind}>> BDC`,
    'q',
    `${PT} 0 0 ${-PT} 0 ${n(heightPx * PT)} cm`,
    ...body,
    'Q',
    'EMC',
  ].join('\n');
}

/** Draws the watermark text centred on the page, faint, along the diagonal or level. */
export function drawWatermark(
  page: PdfPage,
  fonts: FontSet,
  mark: PdfWatermark,
  widthPx: number,
  heightPx: number
): void {
  const text = mark.text.trim();
  if (!text) return;
  const unit = fonts.pick(OVERLAY_FAMILY, true, text).font.widthOfTextAtSize(text, 1) || 1;
  const reach = mark.diagonal ? Math.hypot(widthPx, heightPx) * 0.62 : widthPx * 0.8;
  const size = Math.min(180, Math.max(12, reach / unit));
  const width = fonts.pick(OVERLAY_FAMILY, true, text, false).font.widthOfTextAtSize(text, size);
  const angle = mark.diagonal ? -Math.atan2(heightPx, widthPx) : 0;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const shifted = lineOps(page, fonts, {
    text,
    x: -width / 2,
    baseline: size * 0.35,
    size,
    color: mark.color,
    bold: true,
  }).ops;
  const body = [
    'q',
    page.opacityOperator(Math.min(1, Math.max(0.05, mark.opacity))),
    `${n(c)} ${n(s)} ${n(-s)} ${n(c)} ${n(widthPx / 2)} ${n(heightPx / 2)} cm`,
    shifted,
    'Q',
  ];
  page.pushOperators(overlay(heightPx, body, 'Pagination'));
}

function wrap(fonts: FontSet, text: string, size: number, room: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      const fits = fonts.pick(OVERLAY_FAMILY, false, next, false).font.widthOfTextAtSize(next, size) <= room;
      if (fits || !line) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

/** What one comment reads as: its author and date, its text, then its replies. */
export function commentLines(c: ExportComment): { text: string; bold: boolean }[] {
  const head = [c.author, c.date.slice(0, 10)].filter(Boolean).join('  ');
  return [
    { text: head, bold: true },
    { text: c.text, bold: false },
    ...c.replies.flatMap(r => [
      { text: r.author, bold: true },
      { text: r.text, bold: false },
    ]),
  ].filter(l => l.text);
}

/** Writes the comments of one page in the column to the right of it, each level with its anchor. */
export function drawMarginComments(
  page: PdfPage,
  fonts: FontSet,
  comments: readonly ExportComment[],
  widthPx: number,
  heightPx: number
): void {
  if (!comments.length) return;
  const left = widthPx + COMMENT_GAP;
  const room = MARGIN_COLUMN_PX - COMMENT_GAP * 2;
  const body: string[] = [];
  let floor = 0;
  for (const c of [...comments].sort((a, b) => a.y - b.y)) {
    let y = Math.max(c.y, floor);
    const top = y;
    for (const part of commentLines(c)) {
      for (const line of wrap(fonts, part.text, COMMENT_SIZE, room)) {
        y += COMMENT_LEAD;
        const rtl = isRtlText(line);
        const probe = fonts.pick(OVERLAY_FAMILY, part.bold, line, false).font.widthOfTextAtSize(line, COMMENT_SIZE);
        body.push(
          lineOps(page, fonts, {
            text: line,
            x: rtl ? left + room - probe : left,
            baseline: y,
            size: COMMENT_SIZE,
            color: part.bold ? AUTHOR_COLOR : TEXT_COLOR,
            bold: part.bold,
          }).ops
        );
      }
    }
    const rule = `${n(left - 4)} ${n(top + 2)} m ${n(left - 4)} ${n(y + 4)} l S`;
    body.push(`q 0.6 0.6 0.6 RG 1 w ${rule} Q`);
    floor = y + COMMENT_GAP * 2;
  }
  page.pushOperators(overlay(heightPx, body, 'Pagination'));
}
