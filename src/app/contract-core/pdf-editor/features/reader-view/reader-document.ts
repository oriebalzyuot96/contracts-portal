import { credentialsFor } from 'src/app/shared/security/resource-url';
import { withTextBoxes } from '../../../pdf-to-word/pdf-docx-boxes';
import { buildPdfjsGetDocumentBase } from 'src/app/core/helpers/pdfjs-document-params';
import { loadPdfjs } from 'src/app/core/helpers/pdfjs-loader';
import {
  PAGE_WHITE,
  browserCanvasKit,
  renderPagesWith,
  type BackgroundRenderer,
  type CanvasKit,
} from '../../../pdf-to-word/pdf-docx-background';
import { assertImportablePdf, openWithPdfjs } from '../../../pdf-to-word/pdf-docx-import';
import { frameOf, markerOf, paragraphsOf } from '../../../pdf-to-word/pdf-docx-paragraphs';
import { withRuledTables } from '../../../pdf-to-word/pdf-docx-ruled';
import { splitRunningText } from '../../../pdf-to-word/pdf-docx-running';
import { wordPagesFromPdf, type WordPagesSource } from '../../../pdf-to-word/pdf-docx-source';
import type {
  DocxBackground,
  DocxFrame,
  DocxParagraph,
  DocxSourcePage,
  DocxTable,
} from '../../../pdf-to-word/pdf-docx.types';
import { base64ToBytes } from '../../pdf-page-ops';
import { isVisualOrder } from '../read-aloud/read-aloud.util';
import {
  ReaderBlock,
  ReaderLine,
  ReaderPlaced,
  ReaderTextItem,
  figureSide,
  isNoise,
  labelValueOf,
  placeFigures,
  readerBlocks,
  readerLines,
  repairBrokenTokens,
  withDefinitionRows,
} from './reader-view.util';

/** A file read for the book: each page's blocks, and the pictures they show by key. */
export interface ReaderDocument {
  readonly pages: ReaderBlock[][];
  readonly pictures: ReadonlyMap<string, DocxBackground>;
  readonly pageSizes: readonly { width: number; height: number }[];
}

/** Pictures smaller than this on either side, in points, are rules and specks, not images. */
const MIN_PICTURE_SIDE = 8;
/** At most this many pictures are kept for one file, so a long illustrated file stays light. */
const MAX_PICTURES = 400;
const HEADING_SIZE = 1.15;
const HEADING_MAX = 90;
const SENTENCE_END = /[.!?؟؛;…]["'”’»)]*$/;
const HEADING_WORD =
  /^(article|clause|section|chapter|part|schedule|appendix|annex|exhibit|preamble|recitals?|whereas|definitions|البند|بند|المادة|مادة|الفصل|الباب|الملحق|ملحق|تمهيد|مقدمة|التعريفات|الشروط|أطراف)(?=$|[\s:：\-–(])/iu;

const clean = (text: string): string => repairBrokenTokens(text.replace(/\t+/g, ' '));

function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

function isHeading(paragraph: DocxParagraph, text: string, bodySize: number): boolean {
  if (paragraph.list || text.length > HEADING_MAX || SENTENCE_END.test(text)) return false;
  if (bodySize && paragraph.size >= bodySize * HEADING_SIZE) return true;
  const letters = text.replace(/[^A-Za-z]/g, '');
  const capitals = letters.length >= 3 && letters === letters.toUpperCase() && text.length <= 60;
  const named = HEADING_WORD.test(text) && text.length <= 70;
  return (paragraph.bold || paragraph.center || capitals || named) && text.length <= 70;
}

function rowsOfTable(table: DocxTable): ReaderBlock[] {
  const total = table.widths.reduce((sum, width) => sum + width, 0) || 1;
  const rows = table.rows.map(row => {
    let column = 0;
    return row.cells.map(cell => {
      const span = cell.span ?? 1;
      const width = table.widths.slice(column, column + span).reduce((sum, w) => sum + w, 0);
      column += span;
      const text =
        cell.vMerge === 'continue' ? '' : clean(cell.paragraphs.map(p => p.text).join('\n'));
      return { text, share: width / total };
    });
  });
  const filled = rows.filter(row => row.some(cell => cell.text));
  if (!filled.length) return [];
  const widest = Math.max(...filled.map(row => row.length));
  const used = Array.from({ length: widest }, (_, c) => filled.some(row => row[c]?.text));
  return filled.map(row => {
    const kept = row.filter((_, c) => used[c] || row.length < widest);
    const sum = kept.reduce((all, cell) => all + cell.share, 0) || 1;
    const cells = kept.map(cell => cell.text);
    const pair = cells.length === 2 && !!cells[0] && cells[0].length <= 40;
    return {
      kind: 'row' as const,
      text: cells.filter(Boolean).join(' · '),
      cells,
      columns: kept.map(cell => cell.share / sum),
      pair,
      rtl: table.rtl,
    };
  });
}

/** The blocks one paragraph of the converter reads as. */
function blocksOfParagraph(paragraph: DocxParagraph, bodySize: number): ReaderBlock[] {
  const table = paragraph.table;
  if (table?.flow) {
    return table.rows.flatMap(row =>
      row.cells.flatMap(cell => cell.paragraphs.flatMap(p => blocksOfParagraph(p, bodySize)))
    );
  }
  if (table) return rowsOfTable(table);
  const out: ReaderBlock[] = [];
  const raw = paragraph.text;
  if (paragraph.list) {
    const marker =
      markerOf(String(paragraph.list.fallback.text ?? '')) || paragraph.list.marker.bullet || '•';
    const text = clean(raw);
    if (text) out.push({ kind: 'item', text, marker: marker.trim() });
  } else if (raw.includes('\t') && !raw.includes('\n')) {
    const cells = raw
      .split('\t')
      .map(cell => clean(cell))
      .filter(Boolean);
    if (cells.length > 1) {
      out.push({
        kind: 'row',
        text: cells.join(' · '),
        cells,
        pair: cells.length === 2 && cells[0].length <= 40,
        rtl: paragraph.dir === 'rtl',
      });
    } else if (cells.length) out.push(paragraphBlock(paragraph, cells[0], bodySize));
  } else {
    const text = clean(raw);
    if (text && !isNoise(text)) out.push(paragraphBlock(paragraph, text, bodySize));
  }
  for (const box of paragraph.boxes ?? []) {
    for (const inner of box.paragraphs) out.push(...blocksOfParagraph(inner, bodySize));
  }
  return out;
}

function paragraphBlock(paragraph: DocxParagraph, text: string, bodySize: number): ReaderBlock {
  if (isHeading(paragraph, text, bodySize)) return { kind: 'heading', text };
  const pair = labelValueOf(text);
  if (pair) return { kind: 'row', text: pair.join(' : '), cells: pair, pair: true };
  return { kind: 'paragraph', text };
}

/** The lines of a page as the fallback reconstruction reads them, baseline growing upwards. */
function linesOf(page: DocxSourcePage): ReaderLine[] {
  return [...page.lines]
    .filter(line => line.text.trim())
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map(line => ({
      text: line.text.replace(/\t+/g, ' ').trim(),
      y: page.height - (line.y + line.height),
      height: line.size || line.height,
      left: line.x,
      right: line.x + line.width,
    }));
}

/** An area of a page in points from its top-left corner. */
export interface ReaderBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A picture mostly covered by a form field's box is the field's own drawing, not the document's. */
const FIELD_COVER = 0.6;

function coveredBy(picture: ReaderBox, boxes: readonly ReaderBox[]): boolean {
  const area = Math.max(1, picture.width * picture.height);
  return boxes.some(box => {
    const w = Math.min(picture.x + picture.width, box.x + box.width) - Math.max(picture.x, box.x);
    const h = Math.min(picture.y + picture.height, box.y + box.height) - Math.max(picture.y, box.y);
    return w > 0 && h > 0 && (w * h) / area >= FIELD_COVER;
  });
}

/**
 * The pages of a PDF, as the PDF-to-Word converter maps them (styled lines, tables, lists, text
 * boxes, running headers and footers taken out, images and drawn art cut out at their places),
 * turned into the book's blocks. Pictures go among the text in reading order; pictures of form
 * fields (`fields`, per page) are left out. Only a page without any text is a scanned page; a page
 * whose every line repeats on other pages (a title page) keeps its lines. A page in `drawnOrder`
 * takes its text from there (see `drawnOrderPages`).
 */
export function mapReaderDocument(
  source: readonly DocxSourcePage[],
  prefix: string,
  fields: readonly (readonly ReaderBox[])[] = [],
  drawnOrder: ReadonlyMap<number, readonly ReaderBlock[]> = new Map()
): ReaderDocument {
  const pictures = new Map<string, DocxBackground>();
  const body = splitRunningText(source).body.map(page => withTextBoxes(withRuledTables(page)));
  const frame: DocxFrame = frameOf(body);
  const sizes = body.map(page =>
    paragraphsOf(page, false).flatMap(p => (p.text.length > 20 ? [p.size] : []))
  );
  const bodySize = median(sizes.flat());
  const pages = body.map((page, index) => {
    let flow: ReaderPlaced<ReaderBlock>[] = [];
    try {
      let top = 0;
      flow = paragraphsOf(page, index === 0, frame).flatMap(paragraph => {
        top = paragraph.top ?? top;
        const at = top;
        return blocksOfParagraph(paragraph, bodySize).map(item => ({ top: at, item }));
      });
    } catch {
      flow = [];
    }
    const rebuilt = drawnOrder.get(index);
    if (rebuilt?.length) flow = rebuilt.map((item, at) => ({ top: at, item }));
    const own = source[index] ?? page;
    if (!flow.length && own.lines.some(line => line.text.trim())) {
      flow = withDefinitionRows(readerBlocks(linesOf(own))).map((item, at) => ({ top: at, item }));
    }
    const figures: ReaderPlaced<ReaderBlock>[] = [];
    const lines = own.lines.filter(line => line.text.trim());
    (page.pictures ?? []).forEach((picture, at) => {
      if (picture.behind || pictures.size >= MAX_PICTURES) return;
      if (picture.width < MIN_PICTURE_SIDE || picture.height < MIN_PICTURE_SIDE) return;
      if (coveredBy(picture, fields[index] ?? [])) return;
      const key = `${prefix}:${index}:${at}`;
      pictures.set(key, picture);
      const beside = lines.some(
        line =>
          line.y < picture.y + picture.height &&
          line.y + line.height > picture.y &&
          (line.x > picture.x + picture.width || line.x + line.width < picture.x)
      );
      figures.push({
        top: picture.y,
        item: {
          kind: 'figure',
          text: '',
          figure: {
            key,
            width: picture.width,
            height: picture.height,
            side: figureSide(picture, frame, beside),
            source: 'picture',
          },
        },
      });
    });
    if (!flow.length && !lines.length) {
      return [
        {
          kind: 'scan' as const,
          text: '',
          figure: {
            key: `${prefix}:scan:${index}`,
            width: page.width,
            height: page.height,
            source: 'scan' as const,
          },
        },
      ];
    }
    return placeFigures(flow, figures);
  });
  return {
    pages,
    pictures,
    pageSizes: body.map(page => ({ width: page.width, height: page.height })),
  };
}

/** The bytes behind a source string: a data URL, a blob or web address, or bare base64. */
export async function bytesOfSource(source: string): Promise<Uint8Array> {
  const trimmed = source.trim();
  if (trimmed.startsWith('data:')) return base64ToBytes(trimmed.slice(trimmed.indexOf(',') + 1));
  if (/^(blob:|https?:|\/)/.test(trimmed)) {
    const response = await fetch(trimmed, { credentials: credentialsFor(trimmed) });
    return new Uint8Array(await response.arrayBuffer());
  }
  return base64ToBytes(trimmed);
}

/** pdf.js `AnnotationMode.DISABLE`: the page is drawn without its form fields and notes. */
const ANNOTATIONS_OFF = 0;
/** pdf.js `AnnotationType.WIDGET`: a form field. */
const WIDGET = 20;
/** A picture whose pixels are this close to white everywhere shows nothing. */
const BLANK_LEVEL = 248;
const BLANK_SAMPLE = 64;

function isBlank(canvas: HTMLCanvasElement): boolean {
  const sample = globalThis.document.createElement('canvas');
  sample.width = BLANK_SAMPLE;
  sample.height = BLANK_SAMPLE;
  const context = sample.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  try {
    context.drawImage(canvas, 0, 0, BLANK_SAMPLE, BLANK_SAMPLE);
    const { data } = context.getImageData(0, 0, BLANK_SAMPLE, BLANK_SAMPLE);
    for (let at = 0; at < data.length; at += 4) {
      if (data[at] < BLANK_LEVEL || data[at + 1] < BLANK_LEVEL || data[at + 2] < BLANK_LEVEL) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  } finally {
    sample.width = 0;
    sample.height = 0;
  }
}

/** The converter's canvas, drawing pages on white without their form fields and dropping blank pictures. */
const readerCanvasKit: CanvasKit<HTMLCanvasElement> = {
  ...browserCanvasKit,
  async render(page, viewport, canvas) {
    await page.render({
      canvas,
      viewport,
      annotationMode: ANNOTATIONS_OFF,
      background: PAGE_WHITE,
    }).promise;
  },
  async encode(canvas, mime, quality) {
    if (isBlank(canvas)) return null;
    return browserCanvasKit.encode(canvas, mime, quality);
  },
};

async function openPdfjs(bytes: Uint8Array) {
  const pdfjs = await loadPdfjs();
  return pdfjs.getDocument({ ...buildPdfjsGetDocumentBase(false), data: bytes.slice() });
}

const readerRenderer: BackgroundRenderer = async (pdf, requests, onPage) => {
  if (!requests.length) return new Map();
  const task = await openPdfjs(pdf);
  try {
    return await renderPagesWith(await task.promise, requests, readerCanvasKit, onPage);
  } finally {
    await task.destroy();
  }
};

/** The boxes of each page's form fields, in points from its top-left corner. */
export async function fieldBoxes(bytes: Uint8Array): Promise<ReaderBox[][]> {
  const task = await openPdfjs(bytes);
  try {
    const document = await task.promise;
    const out: ReaderBox[][] = [];
    for (let index = 0; index < document.numPages; index++) {
      const page = await document.getPage(index + 1);
      const viewport = page.getViewport({ scale: 1 });
      const annotations = (await page.getAnnotations().catch(() => [])) as {
        annotationType?: number;
        rect?: number[];
      }[];
      out.push(
        annotations
          .filter(annotation => annotation.annotationType === WIDGET && annotation.rect)
          .map(annotation => {
            const [a, b, c, d, e, f] = viewport.transform;
            const [rx1, ry1, rx2, ry2] = annotation.rect!;
            const x1 = a * rx1 + c * ry1 + e;
            const y1 = b * rx1 + d * ry1 + f;
            const x2 = a * rx2 + c * ry2 + e;
            const y2 = b * rx2 + d * ry2 + f;
            return {
              x: Math.min(x1, x2),
              y: Math.min(y1, y2),
              width: Math.abs(x2 - x1),
              height: Math.abs(y2 - y1),
            };
          })
      );
      page.cleanup();
    }
    return out;
  } catch {
    return [];
  } finally {
    await task.destroy();
  }
}

/**
 * The pages (0-based) that store Arabic letter by letter in the order it is drawn, rebuilt line by
 * line in reading order. The converter reads a page from left to right, which spells such Arabic
 * backwards and loses the spaces between its words.
 */
export async function drawnOrderPages(bytes: Uint8Array): Promise<Map<number, ReaderBlock[]>> {
  const out = new Map<number, ReaderBlock[]>();
  const task = await openPdfjs(bytes);
  try {
    const document = await task.promise;
    for (let index = 0; index < document.numPages; index++) {
      const page = await document.getPage(index + 1);
      const content = await page.getTextContent();
      const items = (content.items as unknown as ReaderTextItem[]).filter(
        item => typeof item.str === 'string'
      );
      if (items.some(item => isVisualOrder(item.str))) {
        out.set(index, withDefinitionRows(readerBlocks(readerLines(items))));
      }
      page.cleanup();
    }
  } catch {
    return out;
  } finally {
    await task.destroy();
  }
  return out;
}

/** A PDF's pages read with the converter, from its bytes; pictures drawn without form fields. */
export async function readSourcePages(bytes: Uint8Array): Promise<DocxSourcePage[]> {
  assertImportablePdf(bytes);
  const reader = await openWithPdfjs(bytes);
  try {
    return await wordPagesFromPdf(
      {
        bytes,
        pageCount: reader.pageCount,
        pageSize: page => reader.pageSize(page),
        pageItems: page => reader.pageItems(page),
        pageRotated: reader.pageRotated ? page => reader.pageRotated!(page) : undefined,
      },
      { renderer: readerRenderer }
    );
  } finally {
    await Promise.resolve(reader.destroy()).catch(() => undefined);
  }
}

/** The pages of the PDF on screen read with the converter, through the editor's own engine. */
export function readShownPages(source: WordPagesSource): Promise<DocxSourcePage[]> {
  return wordPagesFromPdf(source, { renderer: readerRenderer });
}

/** At most this many scanned pages are drawn for one file; later ones show their caption only. */
export const MAX_SCAN_PAGES = 40;

/**
 * Pictures of whole pages (0-based) for the scanned pages, drawn from the file itself, on white,
 * once pdf.js has finished drawing them; a page that comes out blank gets no picture.
 */
export async function renderScans(
  bytes: Uint8Array,
  pages: readonly number[]
): Promise<Map<number, DocxBackground>> {
  const wanted = pages.slice(0, MAX_SCAN_PAGES);
  const rendered = await readerRenderer(
    bytes,
    wanted.map(pageIndex => ({ pageIndex, photographic: true, background: true }))
  );
  const out = new Map<number, DocxBackground>();
  rendered.forEach((page, index) => {
    if (page.background) out.set(index, page.background);
  });
  return out;
}
