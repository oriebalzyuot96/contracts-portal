/**
 * Checks a document against a documented subset of PDF/UA-1 requirements and reports each rule
 * as passed or failed with typed findings, for the UI to show. Passing is not a conformance claim:
 * reading order, contrast and the meaning of alternative text need a person to judge.
 */
import type { PdfDocument } from '../document';
import { AccessibilityRule, FindingSeverity } from '../enums/accessibility-rule.enum';
import { PdfArray, PdfDict, PdfHexString, PdfString } from '../objects';
import type { AccessibilityFinding, AccessibilityReport } from '../types/accessibility.types';

const MAX_ELEMENTS = 200_000;
const MAX_DEPTH = 128;

const ERRORS = new Set([
  AccessibilityRule.NotMarked,
  AccessibilityRule.NoStructureTree,
  AccessibilityRule.NoLanguage,
  AccessibilityRule.NoTitle,
  AccessibilityRule.UntaggedPage,
  AccessibilityRule.FigureWithoutAlt,
  AccessibilityRule.FieldWithoutName,
]);

const hasText = (value: unknown) =>
  (value instanceof PdfString || value instanceof PdfHexString) &&
  value.decodeText().trim().length > 0;

export function checkAccessibility(doc: PdfDocument): AccessibilityReport {
  const findings: AccessibilityFinding[] = [];
  const add = (rule: AccessibilityRule, message: string, page?: number) =>
    findings.push({
      rule,
      severity: ERRORS.has(rule) ? FindingSeverity.Error : FindingSeverity.Warning,
      message,
      page,
    });
  const catalog = doc.catalog;
  if (catalog.lookupMaybe('MarkInfo', PdfDict)?.get('Marked')?.toString() !== 'true')
    add(AccessibilityRule.NotMarked, 'The document is not marked as tagged');
  const root = catalog.lookupMaybe('StructTreeRoot', PdfDict);
  if (!root) add(AccessibilityRule.NoStructureTree, 'The document has no structure tree');
  if (!hasText(catalog.lookup('Lang')))
    add(AccessibilityRule.NoLanguage, 'The document does not declare its language');
  if (!doc.getTitle()?.trim()) add(AccessibilityRule.NoTitle, 'The document has no title');
  if (
    catalog.lookupMaybe('ViewerPreferences', PdfDict)?.get('DisplayDocTitle')?.toString() !== 'true'
  ) {
    add(AccessibilityRule.TitleNotDisplayed, 'Viewers are not asked to show the title');
  }
  doc.getPages().forEach((page, index) => {
    if (page.node.get('Contents') !== undefined && page.node.get('StructParents') === undefined) {
      add(
        AccessibilityRule.UntaggedPage,
        `Page ${index + 1} has content that is not tagged`,
        index
      );
    }
    if (page.node.lookupMaybe('Annots', PdfArray)?.size() && page.node.name('Tabs') !== 'S') {
      add(
        AccessibilityRule.TabOrderNotStructure,
        `Page ${index + 1} does not use the structure for tab order`,
        index
      );
    }
  });
  if (root) checkElements(doc, root, add);
  const fields =
    catalog.lookupMaybe('AcroForm', PdfDict)?.lookupMaybe('Fields', PdfArray)?.asArray() ?? [];
  for (const field of fields) {
    const dict = doc.context.lookupMaybe(field, PdfDict);
    if (dict && !hasText(dict.lookup('TU')))
      add(
        AccessibilityRule.FieldWithoutName,
        `Field ${dict.lookupMaybe('T', PdfString)?.decodeText() ?? ''} has no accessible name`.trim()
      );
  }
  const failed = new Set(findings.map(f => f.rule));
  const rules = Object.values(AccessibilityRule).map(rule => ({ rule, passed: !failed.has(rule) }));
  return { rules, findings, passed: !findings.some(f => f.severity === FindingSeverity.Error) };
}

function checkElements(
  doc: PdfDocument,
  root: PdfDict,
  add: (rule: AccessibilityRule, message: string) => void
): void {
  const seen = new Set<PdfDict>();
  const stack: { node: PdfDict; depth: number }[] = [{ node: root, depth: 0 }];
  let lastHeading = 0;
  for (let visited = 0; stack.length && visited < MAX_ELEMENTS; visited++) {
    const { node, depth } = stack.pop()!;
    if (seen.has(node) || depth > MAX_DEPTH) continue;
    seen.add(node);
    const type = node.name('S');
    const heading = type && /^H([1-6])$/.exec(type);
    if (heading) {
      const level = Number(heading[1]);
      if (level > lastHeading + 1)
        add(AccessibilityRule.HeadingLevelSkipped, `Heading ${type} follows H${lastHeading || 0}`);
      lastHeading = level;
    }
    if (type === 'Figure' && !hasText(node.lookup('Alt')) && !hasText(node.lookup('ActualText'))) {
      add(AccessibilityRule.FigureWithoutAlt, 'A figure has no text alternative');
    }
    if (type === 'Table' && !containsType(doc, node, 'TH'))
      add(AccessibilityRule.TableWithoutHeaders, 'A table has no header cells');
    const kids = node.lookup('K');
    const list = kids instanceof PdfArray ? kids.asArray() : kids ? [kids] : [];
    for (let i = list.length - 1; i >= 0; i--) {
      const kid = doc.context.lookupMaybe(list[i], PdfDict);
      if (kid && kid.name('Type') !== 'OBJR' && kid.name('Type') !== 'MCR')
        stack.push({ node: kid, depth: depth + 1 });
    }
  }
}

function containsType(doc: PdfDocument, node: PdfDict, type: string): boolean {
  const stack: PdfDict[] = [node];
  for (let visited = 0; stack.length && visited < 10_000; visited++) {
    const current = stack.pop()!;
    if (current.name('S') === type) return true;
    const kids = current.lookup('K');
    for (const kid of kids instanceof PdfArray ? kids.asArray() : kids ? [kids] : []) {
      const dict = doc.context.lookupMaybe(kid, PdfDict);
      if (dict) stack.push(dict);
    }
  }
  return false;
}
