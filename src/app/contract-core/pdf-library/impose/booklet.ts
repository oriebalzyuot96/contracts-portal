/**
 * Saddle-stitch booklets: the pages padded to a multiple of four, two to each side of a sheet in
 * imposition order, so the printed stack folded in half reads in order. Each page is drawn as a
 * form XObject (`pageAsForm`), scaled to fit its half and centred, then moved toward the fold by
 * the creep compensation of its sheet.
 */
import { PdfDocument } from '../document';
import { matrixOp, multiply, rgb, rotation, scaling, translation } from '../graphics';
import type { Matrix } from '../types/graphics.types';
import type { PdfPage } from '../page';
import { pageAsForm } from '../tools/page-tools';
import { BindingEdge } from '../enums/impose-binding-edge.enum';
import { SheetOrientation } from '../enums/impose-sheet-orientation.enum';
import { bookletOrder } from './imposition-order';
import type { BookletOptions } from '../types/impose-booklet.types';
import type { Box } from '../models/impose-box.model';

const A4: [number, number] = [595.28, 841.89];
const MARK_LENGTH = 9;
const MARK_GAP = 3;
/** Draws `page` (a page of `sheet`'s document) scaled into `slot`; returns where it landed. */
function placePage(sheet: PdfPage, page: PdfPage, slot: Box, shift: number, fold: number): Box {
  const form = pageAsForm(page);
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  const turned = angle % 180 !== 0;
  const shownWidth = turned ? form.height : form.width;
  const shownHeight = turned ? form.width : form.height;
  const scale = Math.min(slot.width / shownWidth, slot.height / shownHeight);
  const centred = slot.x + (slot.width - shownWidth * scale) / 2;
  const drawnWidth = shownWidth * scale;
  // The creep stops at the fold so an inner page never crosses onto the other half.
  const room = shift >= 0 ? fold - (centred + drawnWidth) : centred - fold;
  const x = centred + Math.sign(shift) * Math.min(Math.abs(shift), Math.max(0, room));
  const y = slot.y + (slot.height - shownHeight * scale) / 2;
  const box = page.getCropBox();
  const offset: Matrix =
    angle === 90
      ? [1, 0, 0, 1, 0, box.width]
      : angle === 180
        ? [1, 0, 0, 1, box.width, box.height]
        : angle === 270
          ? [1, 0, 0, 1, box.height, 0]
          : [1, 0, 0, 1, 0, 0];
  const placed = [
    translation(-box.x, -box.y),
    rotation(-angle),
    offset,
    scaling(scale, scale),
    translation(x, y),
  ].reduce(multiply);
  const name = sheet.addResource('XObject', 'Pg', form.ref);
  sheet.pushOperators('q', matrixOp(placed), `${name.asString()} Do`, 'Q');
  return { x, y, width: shownWidth * scale, height: shownHeight * scale };
}

function line(sheet: PdfPage, x1: number, y1: number, x2: number, y2: number): void {
  sheet.drawLine({
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    thickness: 0.5,
    color: rgb(0, 0, 0),
  });
}

function cropMarks(sheet: PdfPage, box: Box): void {
  const right = box.x + box.width;
  const top = box.y + box.height;
  for (const [x, dx] of [
    [box.x, -1],
    [right, 1],
  ] as const) {
    for (const [y, dy] of [
      [box.y, -1],
      [top, 1],
    ] as const) {
      line(sheet, x + dx * MARK_GAP, y, x + dx * (MARK_GAP + MARK_LENGTH), y);
      line(sheet, x, y + dy * MARK_GAP, x, y + dy * (MARK_GAP + MARK_LENGTH));
    }
  }
}

function foldMarks(sheet: PdfPage, width: number, height: number): void {
  line(sheet, width / 2, height, width / 2, height - MARK_LENGTH);
  line(sheet, width / 2, 0, width / 2, MARK_LENGTH);
}

/** A new document with `source` imposed as a saddle-stitch booklet, one page per sheet side. */
export async function booklet(
  source: PdfDocument,
  options: BookletOptions = {}
): Promise<PdfDocument> {
  const [a, b] = options.sheet ?? A4;
  const landscape =
    (options.orientation ?? SheetOrientation.Landscape) === SheetOrientation.Landscape;
  const width = landscape ? Math.max(a, b) : Math.min(a, b);
  const height = landscape ? Math.min(a, b) : Math.max(a, b);
  const margin = options.margin ?? 18;
  const gutter = options.gutter ?? 18;
  const creep = options.creep ?? 0;
  const binding = options.binding ?? BindingEdge.Left;
  await source.flush();
  const target = await PdfDocument.create();
  const copies = await target.copyPages(source, source.getPageIndices());
  const half = width / 2;
  const slotWidth = half - margin - gutter / 2;
  const slotHeight = height - 2 * margin;
  for (const side of bookletOrder(source.getPageCount(), binding)) {
    const sheet = target.addPage([width, height]);
    const shift = creep * side.sheet;
    const halves: [number | null, Box, number][] = [
      [side.left, { x: margin, y: margin, width: slotWidth, height: slotHeight }, shift],
      [
        side.right,
        { x: half + gutter / 2, y: margin, width: slotWidth, height: slotHeight },
        -shift,
      ],
    ];
    for (const [index, slot, move] of halves) {
      if (index === null) continue;
      const placed = placePage(sheet, copies[index], slot, move, half);
      if (options.cropMarks) cropMarks(sheet, placed);
    }
    if (options.foldMarks) foldMarks(sheet, width, height);
  }
  return target;
}
