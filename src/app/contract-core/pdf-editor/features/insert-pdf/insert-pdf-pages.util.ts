import { ToolBlock } from '../../enums/image-tools-tool-block.enum';
import { RangeProblem } from '../../enums/image-tools-range-problem.enum';
import { parseSplitRanges } from '../image-tools/split-plan.util';
import type { InsertSourceCheck, PagePick } from '../../types/insert-pdf.types';

/**
 * Pages typed like `5, 1-3, 8-` (1-based, either digit system), read with the split-by-ranges
 * parser. They keep the typed order; a page named twice is inserted once, where it first appears.
 */
export function pickPages(text: string, pageCount: number): PagePick {
  const parse = parseSplitRanges(text, pageCount);
  if (!parse.groups) {
    const reversed =
      parse.problem === RangeProblem.OutOfRange && isReversedRange(parse.token, pageCount);
    return {
      pages: null,
      problem: parse.problem,
      token: parse.token,
      ...(reversed ? { reversed } : {}),
    };
  }
  const seen = new Set<number>();
  const pages: number[] = [];
  for (const group of parse.groups) {
    for (const page of group) {
      if (seen.has(page)) continue;
      seen.add(page);
      pages.push(page);
    }
  }
  return { pages, problem: null, token: '' };
}

/** "5-2" with both ends inside the file: the person swapped the ends rather than overshot. */
function isReversedRange(token: string, pageCount: number): boolean {
  const western = token.replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660));
  const match = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(western);
  if (!match) return false;
  const [from, to] = [Number(match[1]), Number(match[2])];
  return from > to && to >= 1 && from <= pageCount;
}

function looksLikePdf(bytes: Uint8Array): boolean {
  return bytes.length > 4 && String.fromCharCode(...bytes.subarray(0, 4)) === '%PDF';
}

/**
 * Reads the chosen file's page count, damage and protection in the PDF worker, so a large file
 * does not stall the editor and no page is drawn. A file that needs a password is refused.
 */
export async function checkInsertSource(bytes: Uint8Array): Promise<InsertSourceCheck> {
  const unreadable: InsertSourceCheck = { pages: 0, block: ToolBlock.Unreadable, repaired: false };
  if (!looksLikePdf(bytes)) return unreadable;
  const pdf = await import('@contract-core/pdf-library');
  const result = await pdf
    .sharedPdfWorker()
    .run({ op: pdf.PdfOperationKind.Info, bytes: bytes.slice() });
  if (result.kind !== pdf.PdfOperationResultKind.Info || result.info.pages < 1) return unreadable;
  if (result.info.encrypted) {
    try {
      await pdf.PdfDocument.load(bytes, { updateMetadata: false });
    } catch (error) {
      if (error instanceof pdf.PdfEncryptedError)
        return { pages: result.info.pages, block: ToolBlock.Protected, repaired: false };
      throw error;
    }
  }
  return { pages: result.info.pages, block: null, repaired: result.info.repairs.length > 0 };
}

/** A new PDF of the listed pages (0-based) of `bytes`, in that order, made in the PDF worker. */
export async function extractSourcePages(
  bytes: Uint8Array,
  pages: readonly number[]
): Promise<Uint8Array> {
  const { sharedPdfWorker } = await import('@contract-core/pdf-library');
  return sharedPdfWorker().extract(bytes.slice(), pages);
}
