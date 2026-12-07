/**
 * True redaction: the content under the given rectangles is removed from the page's content
 * streams, not covered (see {@link Redactor}). Then the fill boxes are drawn, overlapping
 * annotations and their fields' values removed, page thumbnails and private data dropped, and the
 * removed text scrubbed from marked content, the structure tree, /Info, XMP, outlines, page
 * labels, form fields, annotation contents and embedded file names.
 *
 * The redaction is planned and applied in one step: when anything fails, it throws a
 * {@link PdfRedactionError} and the document is left unchanged. Afterwards the document can only
 * be saved in full, since an incremental save would keep the original bytes.
 */
import { IDENTITY } from '../constants/graphics.constants';
import { formatNumber, PdfDict } from '../objects';
import type { PdfPage, Rect } from '../page';
import { latin1Bytes } from '../text-encoding';
import { ScrubTarget } from '../enums/content-scrub-target.enum';
import { normalizeRect } from './geometry';
import { layoutLines } from './layout';
import { parseContent, serializeOps, type ContentOp } from './lexer';
import { removeAnnotations } from './redact-annotations';
import { cloneDict, PdfRedactionError, RedactionPlan } from './redact-plan';
import type { RedactionReport, RedactOptions } from '../types/content-redact.types';
import { Redactor, type Unit } from './redactor';
import { contentBytes, initialState } from './run-context';
import { TermMatcher } from './scrub';
import { DocumentScrubber } from './scrub-document';
import { scrubStructure } from './structure-tree';

export { PdfRedactionError } from './redact-plan';
export type { RedactOptions, RedactionReport } from '../types/content-redact.types';

function emptyReport(): RedactionReport {
  const scrubbed = {} as Record<ScrubTarget, number>;
  for (const target of Object.values(ScrubTarget)) scrubbed[target] = 0;
  return {
    removedText: [],
    glyphsRemoved: 0,
    imagesRemoved: 0,
    imagesBlanked: 0,
    imagesRemovedUnsupported: [],
    pathsRemoved: 0,
    pathsClipped: 0,
    formsRewritten: 0,
    annotationsRemoved: 0,
    graphicsUnder: 0,
    scrubbed,
    scrubbedLocations: [],
    warnings: [],
    requiresFullSave: true,
  };
}

/** Graphics states the operations leave open (extra `Q` operators ignored, as readers do). */
function openStates(ops: readonly ContentOp[]): number {
  let depth = 0;
  for (const o of ops) {
    if (o.op === 'q') depth++;
    else if (o.op === 'Q' && depth > 0) depth--;
  }
  return depth;
}

function fillOps(rects: readonly Rect[], color: readonly [number, number, number]): string {
  const [r, g, b] = color.map(v => formatNumber(Math.max(0, Math.min(1, v))));
  const boxes = rects
    .map(
      rect =>
        `${formatNumber(rect.x)} ${formatNumber(rect.y)} ${formatNumber(rect.width)} ${formatNumber(rect.height)} re`
    )
    .join('\n');
  return `q\n${r} ${g} ${b} rg\n${boxes}\nf\nQ\n`;
}

function plan(
  page: PdfPage,
  areas: readonly Rect[],
  options: RedactOptions,
  report: RedactionReport,
  work: RedactionPlan
): void {
  const context = page.context;
  const redactor = new Redactor(context, areas, options, report, work);
  page.flushDrawing();
  const parsed = parseContent(contentBytes(page.node.get('Contents'), o => context.lookup(o)));
  if (parsed.truncated)
    throw new PdfRedactionError('The page has more operators than the limit; nothing was redacted');
  parsed.warnings.forEach(w => redactor.ctx.warn(w));
  let resources: PdfDict | null = null;
  const unit: Unit = {
    resources: page.resources(),
    isPage: true,
    ownResources: () => {
      if (!resources) {
        resources = cloneDict(context, page.resources());
        work.set(page.node, 'Resources', resources);
      }
      return resources;
    },
  };
  const result = redactor.rewriteUnit(parsed.ops, unit, initialState(IDENTITY));

  const lines = layoutLines(redactor.removedGlyphs, IDENTITY);
  report.removedText.push(...lines.map(l => l.text).filter(t => t.trim()));
  const terms = new Set<string>(options.metadataTerms ?? []);
  for (const line of lines) {
    if (line.text.trim().length >= 3) terms.add(line.text.trim());
    for (const word of line.words) if (word.text.length >= 3) terms.add(word.text);
  }
  const scrub = options.scrubMetadata ?? true;
  const matcher = new TermMatcher(scrub ? terms : []);
  redactor.finish(matcher);

  const color = options.fillColor === undefined ? ([0, 0, 0] as const) : options.fillColor;
  const body = serializeOps(result.ops);
  const head = latin1Bytes('q\n');
  const tail = latin1Bytes(
    `\n${'Q\n'.repeat(openStates(result.ops) + 1)}${color ? fillOps(areas, color) : ''}`
  );
  const content = new Uint8Array(head.length + body.length + tail.length);
  content.set(head);
  content.set(body, head.length);
  content.set(tail, head.length + body.length);
  const contentRef = work.add(context.flateStream(content));
  work.run(() => page.replaceContents(contentRef));
  for (const key of ['Thumb', 'PieceInfo']) if (page.node.has(key)) work.delete(page.node, key);

  if (options.removeAnnotations ?? true)
    report.annotationsRemoved = removeAnnotations(page, areas, work);
  if (scrub)
    scrubStructure(page, redactor.touchedMcids, redactor.emptiedMcids, matcher, work, report);
  if (scrub && !matcher.empty) {
    const catalog = context.lookupMaybe(context.trailerInfo.Root, PdfDict);
    const scrubber = new DocumentScrubber(context, work, matcher, report);
    scrubber.info();
    if (catalog) {
      scrubber.metadata(catalog, page.node);
      scrubber.outlines(catalog);
      scrubber.pageLabels(catalog);
      scrubber.fields(catalog);
      scrubber.annotations(catalog);
      scrubber.embeddedFiles(catalog);
    }
  }
  report.warnings.push(...redactor.ctx.warnings);
}

/**
 * Redacts the rectangles (PDF user space, as `page.drawRectangle` takes them) from the page. See
 * the module comment; throws {@link PdfRedactionError} and changes nothing when it cannot finish.
 * With `textOnly`, a page without text under the rectangles is left as it was.
 */
export function redact(
  page: PdfPage,
  rects: readonly Rect[],
  options: RedactOptions = {}
): RedactionReport {
  const areas = rects
    .map(normalizeRect)
    .filter(
      r => r.width > 0 && r.height > 0 && [r.x, r.y, r.width, r.height].every(Number.isFinite)
    );
  const report = emptyReport();
  if (!areas.length) return report;
  const work = new RedactionPlan(page.context);
  try {
    plan(page, areas, options, report, work);
  } catch (error) {
    if (error instanceof PdfRedactionError) throw error;
    throw new PdfRedactionError(
      `Redaction failed and the document was not changed: ${(error as Error).message}`,
      { cause: error }
    );
  }
  if (options.textOnly && !report.glyphsRemoved) return report;
  work.run(() => page.context.requireFullRewrite('content was redacted'));
  work.commit();
  return report;
}
