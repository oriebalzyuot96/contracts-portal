/**
 * Tags an existing untagged PDF: reading order from the text blocks (columns and right-to-left
 * pages handled), headings, paragraphs, lists, tables, figures, links and form fields as
 * structure elements, running headers, footers, page numbers and decoration as artifacts, and
 * the content streams rewritten with marked content (only BDC and EMC are added or removed, so
 * the pages look exactly as before). Everything is planned first and applied in one step: when
 * anything fails, a {@link PdfAutoTagError} is thrown and the document is unchanged.
 */
import type { PdfDocument } from '../../document';
import { serializeOps } from '../../content/lexer';
import { FitType } from '../../enums/interactive-fit-type.enum';
import { setOutline } from '../../interactive/outlines';
import type { OutlineInput } from '../../types/interactive-outlines.types';
import {
  PdfArray,
  PdfBool,
  PdfDict,
  PdfHexString,
  PdfName,
  PdfString,
  type PdfObject,
} from '../../objects';
import { findRepeatedImages, findRunningText } from './artifacts';
import { PdfAutoTagError } from './autotag-error';
import type { AutoTagOptions, AutoTagReport, PagePlan, PlannedElement } from '../../types/accessibility-autotag.types';
import { rewriteContent } from './content-rewrite';
import { AutoTagErrorReason, AutoTagWarning, PendingInput, TitleSource } from '../../enums/accessibility-autotag-report.enum';
import { BodyStyle, headingLevels, withoutSkips } from './headings';
import { headingRole, isHeading } from './page-blocks';
import { analysePage, buildPage, contentLines } from './page-plan';
import { type PageAnalysis } from '../../models/accessibility-page-analysis.model';
import { scanPage } from './page-scan';
import { countScripts, isArabicTag, languageOf } from './script';
import { type Languages } from '../../models/accessibility-languages.model';
import { TagPlan } from './tag-plan';
import { lineSize } from './tables';
import { BOLD_FONT } from '../../constants/accessibility.constants';
import { countRoles, writeTree } from './tree-writer';
import { type TreePage } from '../../models/accessibility-tree-page.model';

const MAX_TITLE = 200;

const children = (element: PlannedElement) =>
  element.kids.filter((kid): kid is PlannedElement => 'role' in kid);

function textOf(element: PlannedElement): string {
  const own = element.text.trim();
  return own || children(element).map(textOf).join(' ');
}

function walk(elements: readonly PlannedElement[], visit: (element: PlannedElement) => void): void {
  for (const element of elements) {
    visit(element);
    walk(children(element), visit);
  }
}

/** True when the catalog's structure tree has at least one element. */
export function isTagged(doc: PdfDocument): boolean {
  const root = doc.catalog.lookupMaybe('StructTreeRoot', PdfDict);
  if (!root) return false;
  const kids = root.lookup('K');
  if (kids instanceof PdfArray) return kids.size() > 0;
  return kids !== undefined;
}

function emptyReport(pages: number): AutoTagReport {
  return {
    pages,
    elements: {},
    artifacts: {},
    needsOcr: [],
    figures: [],
    fields: [],
    tables: [],
    formXObjects: [],
    warnings: [],
    pending: [],
    language: '',
    title: undefined,
    titleSource: TitleSource.None,
    bookmarksAdded: 0,
    replaced: false,
  };
}

function bodyStyle(analysable: { scan: PageAnalysis['scan']; lines: Set<number> }[]): BodyStyle {
  const body = new BodyStyle();
  for (const { scan, lines } of analysable)
    for (const index of lines) {
      const line = scan.lines[index];
      const glyphs = line.charGlyphs.filter(g => g >= 0 && !scan.store.isSpace(g));
      const bold = glyphs.filter(g => BOLD_FONT.test(scan.store.fonts[g])).length;
      body.add(lineSize(scan, line), glyphs.length, bold);
    }
  return body;
}

const styleOf = (key: string) => {
  const [size, bold] = key.split('|');
  return { size: Number(size), bold: bold === '1' };
};

function titleStyle(first: PageAnalysis | undefined): string | undefined {
  let best: { key: string; size: number } | undefined;
  for (const block of first?.blocks ?? []) {
    if (!block.headingStyle || block.box.y > 0.4 * first!.scan.height) continue;
    const size = styleOf(block.headingStyle).size;
    if (!best || size > best.size) best = { key: block.headingStyle, size };
  }
  return best?.key;
}

function documentLanguage(
  doc: PdfDocument,
  options: AutoTagOptions,
  plans: PagePlan[],
  languages: Languages
): string {
  if (options.lang) return options.lang;
  const existing = doc.catalog.lookup('Lang');
  if (
    (existing instanceof PdfString || existing instanceof PdfHexString) &&
    existing.decodeText().trim()
  )
    return existing.decodeText().trim();
  const counts = { arabic: 0, latin: 0 };
  for (const plan of plans) walk(plan.elements, e => countScripts(e.text, counts));
  return languageOf(counts, languages) ?? languages.latin;
}

function bookmarks(plans: readonly PagePlan[]): OutlineInput[] {
  const root: OutlineInput[] = [];
  const stack: { level: number; item: OutlineInput }[] = [];
  for (const plan of plans)
    for (const element of plan.elements) {
      if (!isHeading(element.role) || !element.text.trim()) continue;
      const level = Number(element.role.slice(1));
      const item: OutlineInput = {
        title: element.text.trim().slice(0, MAX_TITLE),
        destination: {
          pageIndex: plan.scan.index,
          fit: FitType.Xyz,
          left: null,
          top: element.top ?? null,
          zoom: null,
        },
        children: [],
      };
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      (stack.length ? stack[stack.length - 1].item.children! : root).push(item);
      stack.push({ level, item });
    }
  return root;
}

const countItems = (items: readonly OutlineInput[]): number =>
  items.reduce((n, item) => n + 1 + countItems(item.children ?? []), 0);

const restoreEntry = (dict: PdfDict, key: string, previous: PdfObject | undefined) =>
  previous === undefined ? dict.delete(key) : dict.set(key, previous);

function run(doc: PdfDocument, options: AutoTagOptions): AutoTagReport {
  const replacing = isTagged(doc);
  if (replacing && !options.replace)
    throw new PdfAutoTagError(
      AutoTagErrorReason.AlreadyTagged,
      'The document is already tagged; pass replace: true to rebuild its structure'
    );
  const languages: Languages = {
    arabic: options.arabicLang ?? 'ar',
    latin: options.latinLang ?? 'en',
  };
  const context = doc.context;
  const pages = doc.getPages();
  const report = emptyReport(pages.length);
  report.replaced = replacing;
  const scans = pages.map((page, index) => scanPage(page, index));
  const all = scans.map(scan => ({ scan, lines: new Set(scan.lines.map((_, i) => i)) }));
  const running = findRunningText(scans, bodyStyle(all).size);
  const repeated = findRepeatedImages(scans);
  const lineSets = scans.map(scan => ({
    scan,
    lines: contentLines(scan, running.get(scan.index) ?? new Map()),
  }));
  const body = bodyStyle(lineSets);
  const analyses = scans.map(scan => analysePage(scan, running.get(scan.index) ?? new Map(), body));
  const styles = analyses.flatMap(a =>
    a.blocks.flatMap(b => (b.headingStyle ? [styleOf(b.headingStyle)] : []))
  );
  const title = titleStyle(analyses[0]);
  const levels = headingLevels(styles, title ? styleOf(title) : undefined);
  const plan = new TagPlan(context);
  const plans = analyses.map(analysis =>
    buildPage(analysis, {
      levels,
      repeatedImages: repeated.get(analysis.scan.index) ?? new Set(),
      report,
      plan,
      namedParents: new Set(),
    })
  );

  const headings: PlannedElement[] = [];
  for (const page of plans) walk(page.elements, e => isHeading(e.role) && headings.push(e));
  const fixed = withoutSkips(headings.map(h => Number(h.role.slice(1))));
  headings.forEach((heading, i) => (heading.role = headingRole(fixed[i])));

  const lang = documentLanguage(doc, options, plans, languages);
  report.language = lang;
  for (const page of plans)
    for (const element of page.elements) {
      const own = languageOf(countScripts(textOf(element)), languages);
      if (own && isArabicTag(own) !== isArabicTag(lang)) element.lang = own;
    }

  const trees: TreePage[] = plans.map(page => {
    const owners = new Map<number, PlannedElement>();
    walk(page.elements, element => {
      for (const kid of element.kids) if ('atom' in kid) owners.set(kid.atom, element);
    });
    const content = rewriteContent(context, page.scan, owners, page.artifacts);
    page.artifacts.forEach(
      reason => (report.artifacts[reason] = (report.artifacts[reason] ?? 0) + 1)
    );
    const { page: pdfPage, dropOps, formMarkedContent, index } = page.scan;
    if (dropOps.size)
      report.warnings.push({
        code: AutoTagWarning.OldMarkedContentRemoved,
        message: `Page ${index + 1}: ${dropOps.size / 2} old marked-content sequences were removed`,
        page: index,
      });
    if (formMarkedContent)
      report.warnings.push({
        code: AutoTagWarning.FormMarkedContentKept,
        message: `Page ${index + 1}: a form XObject keeps MCIDs the new structure does not use`,
        page: index,
      });
    const stream = plan.add(context.flateStream(serializeOps(content.ops)));
    const previous = pdfPage.node.get('Contents');
    plan.run(
      () => pdfPage.replaceContents(stream),
      () => restoreEntry(pdfPage.node, 'Contents', previous)
    );
    countRoles(page.elements, report.elements);
    return { page: pdfPage, elements: page.elements, content };
  });

  const tree = writeTree(plan, trees, lang);
  trees.forEach((tree_, i) => {
    plan.set(tree_.page.node, 'StructParents', context.obj(tree.pageKeys[i]));
    plan.set(tree_.page.node, 'Tabs', PdfName.of('S'));
    const annots = tree_.page.node.lookupMaybe('Annots', PdfArray);
    for (const item of annots?.asArray() ?? []) {
      const dict = context.lookupMaybe(item, PdfDict);
      const tagged = dict?.name('Subtype') === 'Link' || dict?.name('Subtype') === 'Widget';
      if (dict && !tagged && dict.has('StructParent')) plan.delete(dict, 'StructParent');
    }
  });

  const catalog = doc.catalog;
  plan.set(catalog, 'StructTreeRoot', tree.root);
  const markInfo = new PdfDict(context);
  for (const [key, value] of catalog.lookupMaybe('MarkInfo', PdfDict)?.rawEntries() ?? [])
    markInfo.set(key, value);
  markInfo.set('Marked', PdfBool.of(true));
  plan.set(catalog, 'MarkInfo', markInfo);
  plan.set(catalog, 'Lang', PdfString.of(lang));
  const preferences = new PdfDict(context);
  for (const [key, value] of catalog.lookupMaybe('ViewerPreferences', PdfDict)?.rawEntries() ?? [])
    preferences.set(key, value);
  preferences.set('DisplayDocTitle', PdfBool.of(true));
  plan.set(catalog, 'ViewerPreferences', preferences);

  const existingTitle = doc.getTitle()?.trim();
  const firstH1 = headings
    .find(h => h.role === headingRole(1))
    ?.text.trim()
    .slice(0, MAX_TITLE);
  const newTitle = existingTitle ? undefined : options.title?.trim() || firstH1;
  report.title = existingTitle || newTitle;
  report.titleSource = existingTitle
    ? TitleSource.Existing
    : options.title?.trim()
      ? TitleSource.Option
      : firstH1
        ? TitleSource.Heading
        : TitleSource.None;
  if (newTitle) {
    const infoRef = context.trailerInfo.Info;
    const previous = doc.getInfoDict().get('Title');
    plan.run(
      () => doc.setTitle(newTitle),
      () => {
        if (infoRef === undefined) delete context.trailerInfo.Info;
        else restoreEntry(doc.getInfoDict(), 'Title', previous);
      }
    );
  } else if (!existingTitle)
    report.pending.push({ input: PendingInput.Title, message: 'The document needs a title' });

  const outline = catalog.lookupMaybe('Outlines', PdfDict);
  if ((options.bookmarks ?? true) && !outline?.has('First')) {
    const items = bookmarks(plans);
    if (items.length) {
      const previous = catalog.get('Outlines');
      plan.run(
        () => setOutline(doc, items),
        () => restoreEntry(catalog, 'Outlines', previous)
      );
      report.bookmarksAdded = countItems(items);
    }
  }
  plan.commit();
  return report;
}

/**
 * Tags `doc` in place and reports what was done; see the module comment. Throws
 * {@link PdfAutoTagError} (and changes nothing) for a tagged file without `replace`, a page too
 * large to read, or any other failure.
 */
export function autoTagDocument(doc: PdfDocument, options: AutoTagOptions = {}): AutoTagReport {
  try {
    return run(doc, options);
  } catch (error) {
    throw PdfAutoTagError.from(error);
  }
}
