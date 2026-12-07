/**
 * Reads back what a linearized file claims (ISO 32000-1 Annex F) and checks it: the parameter
 * dictionary, the first-page cross-reference section and trailer, the /Prev and startxref links,
 * where the first page's objects sit, and the page offsets in the hint stream.
 */
import { PdfContext } from '../context';
import { PdfDocument } from '../document';
import { decodeStream } from '../filters/decode';
import { PdfArray, PdfDict, PdfNumber, PdfRef, PdfStream } from '../objects';
import { lastIndexOfBytes, PdfParser, ascii } from '../parser';
import { decodeHintTables, hintedPageOffsets } from './hint-tables';
import { closure, pageWalkStops } from './layout';
import { LinearizationProblemCode as Code } from '../enums/linearize-linearization-problem-code.enum';
import type {
  HintTables,
  LinearizationCheck,
  LinearizationParameters,
  LinearizationProblem,
} from '../types/linearize.types';
import type { XrefSection } from '../models/linearize-xref-section.model';

const HEAD_LIMIT = 1024;
const MAX_REPORTED_PAGES = 5;

/** The parameter dictionary at the start of the file, or null when there is none. */
export function readLinearizationDict(bytes: Uint8Array): PdfDict | null {
  const parser = new PdfParser(bytes, new PdfContext(bytes), 0);
  parser.skipSpace();
  if (parser.pos >= HEAD_LIMIT) return null;
  try {
    const parsed = parser.indirectObject();
    const dict = parsed?.object;
    return dict instanceof PdfDict && dict.has('Linearized') ? dict : null;
  } catch {
    return null;
  }
}

/** Whether the file is linearized and unchanged since (its /L is its length). */
export function isLinearized(bytes: Uint8Array): boolean {
  const dict = readLinearizationDict(bytes);
  return !!dict && dict.number('L') === bytes.length;
}

function parameters(
  dict: PdfDict,
  problems: LinearizationProblem[]
): LinearizationParameters | null {
  const h = dict.lookupMaybe('H', PdfArray)?.asNumbers() ?? [];
  const values = {
    length: dict.number('L'),
    hintOffset: h[0],
    hintLength: h[1],
    firstPageObject: dict.number('O'),
    endOfFirstPage: dict.number('E'),
    pageCount: dict.number('N'),
    mainXrefEntryOffset: dict.number('T'),
  };
  const missing = Object.entries(values).filter(([, v]) => v === undefined || !Number.isInteger(v));
  for (const [key] of missing)
    problems.push({
      code: Code.MissingKey,
      message: `The parameter dictionary has no valid ${key}`,
    });
  return missing.length ? null : (values as LinearizationParameters);
}
/** A classic table at `offset`: its in-use entries and its trailer; null when there is none. */
function readTable(bytes: Uint8Array, context: PdfContext, offset: number): XrefSection | null {
  const parser = new PdfParser(bytes, context, offset);
  if (!parser.expectKeyword('xref')) return null;
  const offsets = new Map<number, number>();
  for (let sections = 0; sections < 1024; sections++) {
    parser.skipSpace();
    const first = parser.unsignedInt();
    if (first < 0) break;
    parser.skipSpace();
    const count = parser.unsignedInt();
    if (count < 0) return null;
    for (let i = 0; i < count; i++) {
      parser.skipSpace();
      const at = parser.unsignedInt();
      parser.skipSpace();
      parser.unsignedInt();
      parser.skipSpace();
      const kind = parser.keyword();
      if (kind === 'n') offsets.set(first + i, at);
    }
  }
  if (!parser.expectKeyword('trailer')) return null;
  parser.skipSpace();
  const trailer = parser.object();
  return trailer instanceof PdfDict ? { offsets, trailer } : null;
}

/** Offset of the white-space before the first entry of the table at `offset`. */
function firstEntryOffset(bytes: Uint8Array, context: PdfContext, offset: number): number {
  const parser = new PdfParser(bytes, context, offset);
  if (!parser.expectKeyword('xref')) return -1;
  parser.skipSpace();
  if (parser.unsignedInt() !== 0) return -1;
  parser.skipSpace();
  if (parser.unsignedInt() < 1) return -1;
  return parser.pos;
}

function lastStartXref(bytes: Uint8Array): number {
  const at = lastIndexOfBytes(bytes, ascii('startxref'), bytes.length);
  if (at < 0) return -1;
  const parser = new PdfParser(bytes, new PdfContext(bytes), at + 9);
  parser.skipSpace();
  return parser.unsignedInt();
}

/** Decodes the primary hint stream of a linearized file. */
export function readHintTables(bytes: Uint8Array, params: LinearizationParameters): HintTables {
  const parser = new PdfParser(bytes, new PdfContext(bytes), params.hintOffset);
  const stream = parser.indirectObject()?.object;
  if (!(stream instanceof PdfStream)) throw new Error('No hint stream at /H');
  const shared = stream.dict.lookupMaybe('S', PdfNumber)?.value ?? 0;
  return decodeHintTables(decodeStream(stream), shared, params.pageCount);
}

/** Checks a file against Annex F; problems are listed, never thrown. */
export async function checkLinearization(bytes: Uint8Array): Promise<LinearizationCheck> {
  const problems: LinearizationProblem[] = [];
  const dict = readLinearizationDict(bytes);
  if (!dict) {
    problems.push({
      code: Code.NoParameterDictionary,
      message: 'No linearization parameter dictionary in the first 1024 bytes',
    });
    return { linearized: false, parameters: null, problems };
  }
  const params = parameters(dict, problems);
  if (!params) return { linearized: false, parameters: null, problems };
  const add = (code: Code, message: string, extra: Partial<LinearizationProblem> = {}) =>
    problems.push({ code, message, ...extra });
  if (params.length !== bytes.length)
    add(Code.LengthMismatch, 'The file length is not /L; it was changed after linearization', {
      expected: params.length,
      actual: bytes.length,
    });

  const context = new PdfContext(bytes);
  const head = new PdfParser(bytes, context, 0);
  head.skipSpace();
  head.indirectObject();
  head.skipSpace();
  const firstXrefAt = head.pos;
  const first = readTable(bytes, context, firstXrefAt);
  const doc = await PdfDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const pages = doc.getPages();
  if (params.pageCount !== pages.length)
    add(Code.PageCountMismatch, '/N is not the number of pages', {
      expected: pages.length,
      actual: params.pageCount,
    });
  if (pages[0]?.ref.objectNumber !== params.firstPageObject)
    add(Code.FirstPageObjectMismatch, '/O is not the first page', {
      expected: pages[0]?.ref.objectNumber,
      actual: params.firstPageObject,
    });

  const hintObject = (() => {
    if (params.hintOffset + params.hintLength > bytes.length) return undefined;
    try {
      return new PdfParser(bytes, context, params.hintOffset).indirectObject()?.object;
    } catch {
      return undefined;
    }
  })();
  if (!(hintObject instanceof PdfStream))
    add(Code.HintStreamInvalid, '/H does not point at a stream object');

  if (!first) {
    add(
      Code.FirstPageXrefInvalid,
      'No cross-reference table and trailer after the parameter dictionary'
    );
  } else {
    const catalog = doc.context.trailerInfo.Root;
    const catalogNumber = catalog instanceof PdfRef ? catalog.objectNumber : -1;
    if (!first.offsets.has(catalogNumber) || !first.offsets.has(params.firstPageObject))
      add(
        Code.FirstPageXrefIncomplete,
        'The first-page section does not index the catalog and first page'
      );
    const prev = first.trailer.number('Prev');
    const main = prev === undefined ? null : readTable(bytes, context, prev);
    if (!main)
      add(Code.PrevMismatch, 'The first-page trailer /Prev is not a cross-reference table');
    else {
      const expected = firstEntryOffset(bytes, context, prev!);
      if (expected !== params.mainXrefEntryOffset)
        add(Code.MainXrefMismatch, '/T is not the white-space before entry 0 of the main table', {
          expected,
          actual: params.mainXrefEntryOffset,
        });
    }
    if (lastStartXref(bytes) !== firstXrefAt && params.length === bytes.length)
      add(Code.StartXrefMismatch, 'startxref does not point at the first-page table', {
        expected: firstXrefAt,
        actual: lastStartXref(bytes),
      });
  }

  const offsetOf = (n: number) => {
    const entry = doc.context.xrefEntries().get(n);
    return entry && 'offset' in entry ? entry.offset : -1;
  };
  if (params.endOfFirstPage > bytes.length) {
    add(Code.EndOfFirstPageInvalid, '/E is beyond the end of the file');
  } else if (pages.length) {
    const stop = pageWalkStops(doc);
    const firstObjects = closure(doc.context, pages[0].ref.objectNumber, stop, () => true);
    const late = firstObjects.find(n => offsetOf(n) >= params.endOfFirstPage);
    if (late !== undefined)
      add(Code.EndOfFirstPageInvalid, `Object ${late} of the first page lies after /E`, {
        expected: params.endOfFirstPage,
        actual: offsetOf(late),
      });
  }

  if (hintObject instanceof PdfStream) {
    try {
      const tables = readHintTables(bytes, params);
      const hinted = hintedPageOffsets(tables, [params.hintOffset, params.hintLength]);
      let reported = 0;
      pages.forEach((page, i) => {
        const actual = offsetOf(page.ref.objectNumber);
        if (hinted[i] !== actual && reported++ < MAX_REPORTED_PAGES)
          add(
            Code.HintPageOffsetMismatch,
            `Page ${i + 1} does not start where the hint table says`,
            {
              page: i,
              expected: hinted[i],
              actual,
            }
          );
      });
    } catch (error) {
      add(Code.HintTableUnreadable, `The hint stream could not be read: ${String(error)}`);
    }
  }
  return { linearized: problems.length === 0, parameters: params, problems };
}
