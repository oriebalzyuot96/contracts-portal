import { formatNumber, grayscale, PdfDocument, type PdfPage } from '@contract-core/pdf-library';
import { contentBytes } from '@contract-core/pdf-library/content';
import { yieldToUi } from '../editor-port/event-loop.util';
import type { SheetPlan } from '../../types/n-up.types';
import type { PageForm } from '../../models/n-up-page-form.model';

const BORDER_GREY = 0.55;
const BORDER_WIDTH = 0.5;
const YIELD_EVERY_SHEETS = 25;
/**
 * A page turned into a form XObject that can be drawn on another page. The PDF library has no
 * page embedding yet, so the form is assembled from the page's content and resources here.
 * Annotations (links, form fields) are not part of a page's content and are left behind.
 */
function pageForm(page: PdfPage): PageForm {
  const context = page.context;
  const box = page.getCropBox();
  const content = contentBytes(page.node.get('Contents'), object => context.lookup(object));
  const stream = context.flateStream(content, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: [box.x, box.y, box.x + box.width, box.y + box.height],
    Resources: page.resources() ?? {},
  });
  const turn = ((Math.round(page.getRotation().angle / 90) % 4) + 4) % 4;
  const right = box.x + box.width;
  const top = box.y + box.height;
  switch (turn) {
    case 1:
      return {
        ref: context.register(stream),
        upright: [0, -1, 1, 0, -box.y, right],
        width: box.height,
        height: box.width,
      };
    case 2:
      return {
        ref: context.register(stream),
        upright: [-1, 0, 0, -1, right, top],
        width: box.width,
        height: box.height,
      };
    case 3:
      return {
        ref: context.register(stream),
        upright: [0, 1, -1, 0, top, -box.x],
        width: box.height,
        height: box.width,
      };
    default:
      return {
        ref: context.register(stream),
        upright: [1, 0, 0, 1, -box.x, -box.y],
        width: box.width,
        height: box.height,
      };
  }
}

function numbers(...values: number[]): string {
  return values.map(formatNumber).join(' ');
}

/**
 * A new PDF with the pages of `bytes` laid out several to a sheet as planned: each page scaled
 * to fit its place, centred and clipped to it, with a hairline border round it when asked.
 */
export async function writeNUp(
  bytes: Uint8Array,
  sheets: readonly SheetPlan[],
  borders = false
): Promise<Uint8Array> {
  const source = await PdfDocument.load(bytes, { updateMetadata: false });
  const target = await PdfDocument.create();
  const wanted = [...new Set(sheets.flatMap(sheet => sheet.cells.map(cell => cell.page)))].filter(
    (page): page is number => page !== null && page < source.getPageCount()
  );
  const copies = await target.copyPages(source, wanted);
  const forms = new Map<number, PageForm>();
  wanted.forEach((page, index) => forms.set(page, pageForm(copies[index])));

  for (const [index, plan] of sheets.entries()) {
    const sheet = target.addPage([plan.width, plan.height]);
    for (const cell of plan.cells) {
      const form = cell.page === null ? undefined : forms.get(cell.page);
      if (!form) continue;
      const bottom = plan.height - cell.y - cell.height;
      const scale = Math.min(cell.width / form.width, cell.height / form.height);
      const x = cell.x + (cell.width - form.width * scale) / 2;
      const y = bottom + (cell.height - form.height * scale) / 2;
      const [a, b, c, d, e, f] = form.upright;
      const name = sheet.addResource('XObject', 'Fm', form.ref).asString();
      sheet.pushOperators(
        'q',
        `${numbers(cell.x, bottom, cell.width, cell.height)} re W n`,
        `${numbers(a * scale, b * scale, c * scale, d * scale, e * scale + x, f * scale + y)} cm`,
        `${name} Do`,
        'Q'
      );
      if (borders) {
        sheet.drawRectangle({
          x,
          y,
          width: form.width * scale,
          height: form.height * scale,
          borderColor: grayscale(BORDER_GREY),
          borderWidth: BORDER_WIDTH,
        });
      }
    }
    if (index % YIELD_EVERY_SHEETS === YIELD_EVERY_SHEETS - 1) await yieldToUi();
  }
  return target.save();
}
