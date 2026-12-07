/**
 * A page without its text: the text-showing operators are dropped from the page content and the
 * text rendering mode is forced to invisible, so Form XObjects that inherit it draw no text either.
 * Images, paths, shadings and everything else are kept as they were.
 */
import { PdfNumber } from '../objects';
import type { PdfPage } from '../page';
import { contentBytes } from './interpreter';
import { parseContent, serializeOps, type ContentOp } from './lexer';
import type { StripTextOptions } from '../models/content-strip-text-options.model';
import type { StripTextResult } from '../models/content-strip-text-result.model';

const SHOW_OPS = new Set(['Tj', 'TJ', "'", '"']);

/** Rewrites the page's content without its text. Throws when the content has more operators than are read. */
export function stripPageText(page: PdfPage, options: StripTextOptions = {}): StripTextResult {
  page.flushDrawing();
  const context = page.context;
  const parsed = parseContent(contentBytes(page.node.get('Contents'), o => context.lookup(o)));
  if (parsed.truncated) throw new Error('The page has more operators than the limit');
  const dropped = new Uint8Array(parsed.ops.length);
  for (const [from, to] of options.drop ?? []) dropped.fill(1, Math.max(0, from), Math.min(parsed.ops.length, to + 1));
  const kept: ContentOp[] = [{ op: 'Tr', operands: [PdfNumber.of(3)] }];
  let removed = 0;
  parsed.ops.forEach((operation, index) => {
    if (SHOW_OPS.has(operation.op)) {
      removed++;
      return;
    }
    if (dropped[index]) return;
    kept.push(operation.op === 'Tr' ? { op: 'Tr', operands: [PdfNumber.of(3)] } : operation);
  });
  const ref = context.register(context.flateStream(serializeOps(kept)));
  page.replaceContents(ref);
  return { textOperatorsRemoved: removed };
}
