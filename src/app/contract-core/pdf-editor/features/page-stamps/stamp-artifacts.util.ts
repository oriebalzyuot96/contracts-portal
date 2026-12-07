import {
  contentBytes,
  parseContent,
  serializeOps,
  type ContentOp,
} from '@contract-core/pdf-library/content';
import { PdfDict, PdfName } from '@contract-core/pdf-library';
import type { PdfPage } from '@contract-core/pdf-library';

/**
 * The marked-content tag that opens a pagination artifact of the given subtype. Stamps are page
 * furniture, not content: screen readers skip what is marked as an artifact.
 */
export function artifactStart(subtype?: string): string {
  return subtype
    ? `/Artifact <</Type /Pagination /Subtype /${subtype}>> BDC`
    : '/Artifact <</Type /Pagination>> BDC';
}

function opensArtifact(op: ContentOp, subtype: string): boolean {
  if (op.op !== 'BDC') return false;
  const [tag, properties] = op.operands;
  return (
    tag instanceof PdfName &&
    tag.value === 'Artifact' &&
    properties instanceof PdfDict &&
    properties.get('Subtype') instanceof PdfName &&
    (properties.get('Subtype') as PdfName).value === subtype
  );
}

/**
 * Takes out of the page every pagination artifact of `subtype` an earlier run wrote, with all it
 * draws. The page is rewritten only when it has one; returns how many were removed.
 */
export function removeArtifacts(page: PdfPage, subtype: string): number {
  page.flushDrawing();
  const context = page.context;
  const contents = page.node.get('Contents');
  if (!contents) return 0;
  const parsed = parseContent(contentBytes(contents, o => context.lookup(o)));
  if (parsed.truncated || !parsed.ops.some(op => opensArtifact(op, subtype))) return 0;
  const kept: ContentOp[] = [];
  let removed = 0;
  let depth = 0;
  for (const op of parsed.ops) {
    if (depth > 0) {
      if (op.op === 'BDC' || op.op === 'BMC') depth++;
      else if (op.op === 'EMC') depth--;
      continue;
    }
    if (opensArtifact(op, subtype)) {
      depth = 1;
      removed++;
      continue;
    }
    kept.push(op);
  }
  page.replaceContents(context.register(context.flateStream(serializeOps(kept))));
  return removed;
}
