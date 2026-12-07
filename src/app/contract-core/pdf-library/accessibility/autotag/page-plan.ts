/**
 * One page's structure: elements for its blocks, tables, figures, links and form fields in
 * reading order, each painted run given to exactly one element or marked as an artifact.
 */
import { layoutBlocks } from '../../content/blocks';
import type { TextBlock, TextLine } from '../../types/content-text.types';
import { StructureType } from '../../enums/structure-type.enum';
import type { Rect } from '../../page';
import { PdfDict, PdfHexString, PdfString } from '../../objects';
import type { FoundTable } from '../../types/accessibility-analysis.types';
import { accessibleName, fieldLabel, fieldOf, fullName, pageAnnotations } from './annotations';
import { type PageAnnotation } from '../../models/accessibility-page-annotation.model';
import type {
  AutoTagReport,
  PagePlan,
  PageScan,
  PlannedElement,
  PlannedKid,
} from '../../types/accessibility-autotag.types';
import { AltSource, ArtifactReason, AutoTagWarning, FieldNameSource, FormXObjectHandling, PendingInput } from '../../enums/accessibility-autotag-report.enum';
import { AtomKind } from '../../enums/accessibility-atom-kind.enum';
import { captionAlt, findCaption, imageArtifact } from './figures';
import { BodyStyle, headingStyle, styleKey } from './headings';
import { blockElements, element } from './page-blocks';
import { type Leaf } from '../../models/accessibility-leaf.model';
import { toView } from './page-scan';
import { findTables, lineSize } from './tables';
import type { PageAnalysis } from '../../models/accessibility-page-analysis.model';
import type { PageContext } from '../../models/accessibility-page-context.model';

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-ﻼ]/;

/** Lines of the page that are content (not running headers, footers or page numbers). */
export function contentLines(
  scan: PageScan,
  artifactLines: ReadonlyMap<number, ArtifactReason>
): Set<number> {
  const free = new Set<number>();
  scan.lines.forEach((line, i) => {
    if (!artifactLines.has(i) && line.text.trim()) free.add(i);
  });
  return free;
}

/**
 * Blocks cut again where lines are far apart or a table or image sits between them (the reading
 * order blocks are laid out without them, so text on both sides can end up in one block).
 */
function splitBlocks(
  scan: PageScan,
  blocks: readonly TextBlock[],
  obstacles: readonly Rect[]
): TextBlock[] {
  const out: TextBlock[] = [];
  for (const block of blocks) {
    const groups: TextLine[][] = [];
    let previous: Rect | null = null;
    for (const line of block.lines) {
      const box = toView(scan, line.bbox);
      const size = lineSize(scan, line);
      const cut =
        previous !== null &&
        (box.y - (previous.y + previous.height) > 1.8 * size ||
          obstacles.some(
            o =>
              o.y >= previous!.y + previous!.height - 1 &&
              o.y + o.height <= box.y + 1 &&
              Math.min(o.x + o.width, box.x + box.width) - Math.max(o.x, box.x) > 0
          ));
      if (!groups.length || cut) groups.push([line]);
      else groups[groups.length - 1].push(line);
      previous = box;
    }
    if (groups.length <= 1) out.push(block);
    else for (const group of groups) out.push(...layoutBlocks(group, scan.store, scan.view));
  }
  return out;
}

export function analysePage(
  scan: PageScan,
  artifactLines: ReadonlyMap<number, ArtifactReason>,
  body: BodyStyle
): PageAnalysis {
  const free = contentLines(scan, artifactLines);
  const tables = findTables(scan, free);
  const lines = [...free].map(i => scan.lines[i]);
  const obstacles = [
    ...tables.map(t => t.box),
    ...scan.atoms
      .filter(
        a =>
          !a.inArtifact &&
          a.bounds &&
          (a.kind === AtomKind.Image || (a.kind === AtomKind.Form && a.hasImage))
      )
      .map(a => toView(scan, a.bounds!)),
  ];
  const laid = splitBlocks(scan, layoutBlocks(lines, scan.store, scan.view), obstacles);
  const blocks = laid.map(block => {
    const style = headingStyle(block, body);
    return { block, headingStyle: style ? styleKey(style) : null, box: toView(scan, block.bbox) };
  });
  return { scan, artifactLines, tables, blocks };
}

function tableElement(table: FoundTable, leaves: Leaf[]): PlannedElement {
  const root = element(StructureType.Table);
  table.rows.forEach((row, r) => {
    const tr = element(StructureType.TableRow);
    for (const cell of row) {
      const header = r === 0;
      const td = element(header ? StructureType.TableHeader : StructureType.TableData, cell.text);
      if (header) td.scope = 'Column';
      leaves.push({ element: td, glyphs: cell.glyphs, cell: true });
      tr.kids.push(td);
    }
    root.kids.push(tr);
  });
  root.text = table.rows.map(r => r.map(c => c.text).join(' ')).join(' ');
  return root;
}

/** Inserts an element before the first one that starts below it and overlaps it horizontally. */
function place(
  list: { element: PlannedElement; box: Rect }[],
  item: { element: PlannedElement; box: Rect }
): void {
  const at = list.findIndex(
    other =>
      other.box.y >= item.box.y - 2 &&
      Math.min(other.box.x + other.box.width, item.box.x + item.box.width) -
        Math.max(other.box.x, item.box.x) >
        0
  );
  if (at < 0) list.push(item);
  else list.splice(at, 0, item);
}

function isAtom(kid: PlannedKid): kid is { atom: number } {
  return 'atom' in kid;
}

/** Gives each text run to the leaf with most of its glyphs and drops leaves left without content. */
function assignRuns(scan: PageScan, leaves: Leaf[], report: AutoTagReport): Set<number> {
  const counts = new Map<number, Map<Leaf, number>>();
  for (const leaf of leaves)
    for (const g of leaf.glyphs) {
      const atom = scan.store.items[g];
      let byLeaf = counts.get(atom);
      if (!byLeaf) counts.set(atom, (byLeaf = new Map()));
      byLeaf.set(leaf, (byLeaf.get(leaf) ?? 0) + 1);
    }
  const owner = new Map<number, Leaf>();
  let shared = 0;
  let mergedForms = 0;
  for (const [atom, byLeaf] of counts) {
    let best: Leaf | null = null;
    let most = -1;
    for (const [leaf, n] of byLeaf) if (n > most) [best, most] = [leaf, n];
    owner.set(atom, best!);
    const sharing = [...byLeaf.keys()];
    const labelPair =
      sharing.length === 2 && sharing.some(l => l.label && sharing.includes(l.label.body));
    if (sharing.length > 1 && !labelPair) {
      if (scan.atoms[atom].kind === AtomKind.Form) mergedForms++;
      else shared++;
    }
  }
  for (const leaf of leaves) {
    const seen = new Set<number>();
    for (const g of leaf.glyphs) {
      const atom = scan.store.items[g];
      if (seen.has(atom) || owner.get(atom) !== leaf) continue;
      seen.add(atom);
      leaf.element.kids.push({ atom });
    }
    if (leaf.glyphs.some(g => scan.shaped[g]) && ARABIC.test(leaf.element.text))
      leaf.element.actualText = leaf.element.text;
    if (leaf.label && !leaf.element.kids.length)
      leaf.label.body.element.text = `${leaf.label.text} ${leaf.label.body.element.text}`;
  }
  const page = scan.index;
  if (shared)
    report.warnings.push({
      code: AutoTagWarning.SharedOperator,
      message: `Page ${page + 1}: ${shared} text operators show text of more than one element`,
      page,
    });
  if (mergedForms)
    report.warnings.push({
      code: AutoTagWarning.FormTextMerged,
      message: `Page ${page + 1}: ${mergedForms} form XObjects hold text of several elements`,
      page,
    });
  return new Set(owner.keys());
}

/** Removes leaves without content (cells excepted) and groups left empty. */
function prune(kids: PlannedKid[], cells: ReadonlySet<PlannedElement>): PlannedKid[] {
  return kids.filter(kid => {
    if (isAtom(kid) || 'annotation' in kid) return true;
    kid.kids = prune(kid.kids, cells);
    return kid.kids.length > 0 || cells.has(kid);
  });
}

/** Moves the runs a link covers into a Link element where they sit; returns false when it covers none. */
function wrapLink(
  elements: PlannedElement[],
  atoms: ReadonlySet<number>,
  link: PlannedElement
): boolean {
  for (const parent of elements) {
    const index = parent.kids.findIndex(kid => isAtom(kid) && atoms.has(kid.atom));
    if (index >= 0) {
      const covered = parent.kids.filter(kid => isAtom(kid) && atoms.has(kid.atom));
      parent.kids = parent.kids.filter(kid => !(isAtom(kid) && atoms.has(kid.atom)));
      link.kids.unshift(...covered);
      parent.kids.splice(index, 0, link);
      return true;
    }
    const nested = parent.kids.filter(
      (kid): kid is PlannedElement => !isAtom(kid) && 'role' in kid
    );
    if (wrapLink(nested, atoms, link)) return true;
  }
  return false;
}

function linkAtoms(scan: PageScan, annotation: PageAnnotation): Set<number> {
  const { x, y, width, height } = annotation.rect;
  const found = new Set<number>();
  scan.atoms.forEach((atom, index) => {
    if (
      (atom.kind !== AtomKind.Text && atom.kind !== AtomKind.Form) ||
      !atom.bounds ||
      !atom.glyphs
    )
      return;
    const cx = atom.bounds.x + atom.bounds.width / 2;
    const cy = atom.bounds.y + atom.bounds.height / 2;
    if (cx >= x - 1 && cx <= x + width + 1 && cy >= y - 1 && cy <= y + height + 1) found.add(index);
  });
  return found;
}

/** Parent fields (a group such as applicant.*) get their partial name as accessible name when they have none. */
function nameParents(field: PdfDict, ctx: PageContext): void {
  let node = field.lookupMaybe('Parent', PdfDict);
  for (let depth = 0; node && depth < 32; depth++) {
    const partial = node.lookupMaybe('T', PdfString, PdfHexString)?.decodeText();
    if (partial && !accessibleName(node) && !ctx.namedParents.has(node)) {
      ctx.namedParents.add(node);
      ctx.plan.set(node, 'TU', PdfHexString.fromText(partial));
    }
    node = node.lookupMaybe('Parent', PdfDict);
  }
}

function nameField(
  scan: PageScan,
  annotation: PageAnnotation,
  free: Set<number>,
  ctx: PageContext
): void {
  const field = fieldOf(annotation.dict);
  const name = fullName(field);
  const existing = accessibleName(field);
  if (ctx.report.fields.some(f => f.name === name && name)) return;
  if (existing) {
    ctx.report.fields.push({ name, accessibleName: existing, source: FieldNameSource.Existing });
    return;
  }
  nameParents(field, ctx);
  const label = fieldLabel(scan, annotation.rect, free);
  const text = label ?? name;
  if (!text) return;
  ctx.plan.set(field, 'TU', PdfHexString.fromText(text));
  ctx.report.fields.push({
    name,
    accessibleName: text,
    source: label ? FieldNameSource.Label : FieldNameSource.Name,
  });
}

/** The page's elements and artifacts. */
export function buildPage(analysis: PageAnalysis, ctx: PageContext): PagePlan {
  const { scan, artifactLines, tables } = analysis;
  const { report } = ctx;
  const page = scan.index;
  const { elements: list, leaves } = blockElements(scan, analysis.blocks, ctx.levels);
  for (const table of tables) {
    place(list, { element: tableElement(table, leaves), box: table.box });
    report.tables.push({
      page,
      rows: table.rows.length,
      columns: table.columns,
      ruled: table.ruled,
      boldHeader: table.boldHeader,
    });
    if (!table.boldHeader)
      report.warnings.push({
        code: AutoTagWarning.HeaderRowAssumed,
        message: `Page ${page + 1}: the first row of a table was taken as its header row`,
        page,
      });
  }
  const artifacts = new Map<number, ArtifactReason>();
  const lineReason = new Map<number, ArtifactReason>();
  artifactLines.forEach((reason, line) => {
    for (const g of scan.lines[line].charGlyphs)
      if (g >= 0) lineReason.set(scan.store.items[g], reason);
  });
  const owned = assignRuns(scan, leaves, report);
  const hasText = scan.store.count > 0;
  const captions = analysis.blocks.map(b => ({ box: b.box, text: b.block.text }));
  let pictures = 0;
  const orphan = element(StructureType.Paragraph);
  scan.atoms.forEach((atom, index) => {
    if (atom.inArtifact || atom.kind === AtomKind.Clip) return;
    if (atom.kind === AtomKind.Path || atom.kind === AtomKind.Shading) {
      artifacts.set(index, ArtifactReason.Decoration);
      return;
    }
    if (atom.kind === AtomKind.Text || (atom.kind === AtomKind.Form && atom.glyphs)) {
      if (owned.has(index)) {
        if (atom.kind === AtomKind.Form)
          report.formXObjects.push({
            page,
            name: atom.formName ?? '',
            handling: FormXObjectHandling.Tagged,
          });
        return;
      }
      const reason = lineReason.get(index);
      if (reason || !atom.glyphs) artifacts.set(index, reason ?? ArtifactReason.Decoration);
      else orphan.kids.push({ atom: index });
      return;
    }
    if (atom.kind === AtomKind.Form && !atom.hasImage) {
      artifacts.set(index, ArtifactReason.FormXObject);
      report.formXObjects.push({
        page,
        name: atom.formName ?? '',
        handling: FormXObjectHandling.Artifact,
      });
      return;
    }
    const box = atom.bounds
      ? toView(scan, atom.bounds)
      : { x: 0, y: 0, width: scan.width, height: scan.height };
    const reason = ctx.repeatedImages.has(index)
      ? ArtifactReason.RepeatedImage
      : atom.kind === AtomKind.Image
        ? imageArtifact(box, scan, hasText)
        : null;
    if (reason) {
      artifacts.set(index, reason);
      return;
    }
    pictures++;
    const figure = element(StructureType.Figure);
    figure.kids.push({ atom: index });
    const caption = findCaption(box, captions);
    figure.alt = caption ? captionAlt(caption.text) : '';
    figure.text = figure.alt;
    place(list, { element: figure, box });
    if (atom.kind === AtomKind.Form)
      report.formXObjects.push({
        page,
        name: atom.formName ?? '',
        handling: FormXObjectHandling.Figure,
      });
    report.figures.push({
      page,
      rect: atom.bounds ?? { x: 0, y: 0, width: 0, height: 0 },
      alt: figure.alt,
      altSource: caption ? AltSource.Caption : AltSource.None,
      guessed: !!caption,
    });
    report.pending.push(
      caption
        ? {
            input: PendingInput.FigureAltReview,
            message: `Page ${page + 1}: confirm the figure description taken from its caption`,
            page,
          }
        : { input: PendingInput.FigureAlt, message: `Page ${page + 1}: describe the figure`, page }
    );
    if (caption)
      report.warnings.push({
        code: AutoTagWarning.AltFromCaption,
        message: `Page ${page + 1}: a figure's alternative text was taken from its caption`,
        page,
      });
  });
  if (orphan.kids.length)
    list.push({ element: orphan, box: { x: 0, y: scan.height, width: scan.width, height: 0 } });
  if (!hasText && pictures) {
    report.needsOcr.push(page);
    report.pending.push({
      input: PendingInput.Ocr,
      message: `Page ${page + 1} shows no text; run OCR on it`,
      page,
    });
  }
  const cells = new Set(leaves.filter(l => l.cell).map(l => l.element));
  const top = prune(
    list.map(e => e.element),
    cells
  ) as PlannedElement[];
  const boxes = list.filter(e => top.includes(e.element));
  const free = contentLines(scan, artifactLines);
  for (const annotation of pageAnnotations(scan)) {
    const kid = { annotation: annotation.ref, dict: annotation.dict };
    const box = toView(scan, annotation.rect);
    if (annotation.link) {
      const link = element(StructureType.Link);
      link.kids.push(kid);
      if (wrapLink(top, linkAtoms(scan, annotation), link)) continue;
      report.warnings.push({
        code: AutoTagWarning.LinkWithoutText,
        message: `Page ${page + 1}: a link covers no text`,
        page,
      });
      place(boxes, { element: link, box });
      continue;
    }
    const form = element(StructureType.Form);
    form.kids.push(kid);
    place(boxes, { element: form, box });
    nameField(scan, annotation, free, ctx);
  }
  return { scan, elements: boxes.map(b => b.element), artifacts };
}
