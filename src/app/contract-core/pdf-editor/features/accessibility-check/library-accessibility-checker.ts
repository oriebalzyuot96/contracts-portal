import {
  AccessibilityRule,
  checkAccessibility,
  FindingSeverity,
  PdfArray,
  PdfDict,
  PdfDocument,
  PdfHexString,
  PdfName,
  PdfRef,
  PdfStream,
  PdfString,
  SaveMode,
  type PdfPage,
} from '@contract-core/pdf-library';
import { extractText } from '@contract-core/pdf-library/content';
import { PdfForm, readOutline } from '@contract-core/pdf-library/interactive';
import { yieldToUi } from '../editor-port/event-loop.util';
import { applyBatchTo, documentFacts } from './a11y-tagging';
import type {
  A11yBatchRequest,
  A11yBatchResult,
  A11yFinding,
  A11yFixRequest,
  A11yReport,
  PdfAccessibilityChecker,
} from '../../types/accessibility-check.types';
import { A11yFix } from '../../enums/accessibility-check-a11y-fix.enum';
import { A11yRule } from '../../enums/accessibility-check-a11y-rule.enum';
import { A11ySeverity } from '../../enums/accessibility-check-a11y-severity.enum';
import { A11Y_MAX_PAGES, A11Y_BOOKMARK_PAGES, A11Y_MAX_PER_RULE } from '../../constants/accessibility-check-2.constants';
import type { Where } from '../../models/accessibility-check-where.model';

const MAX_ELEMENTS = 200_000;
const YIELD_EVERY_PAGES = 20;
const SIGNATURE_FIELD = 'signature';

const ALWAYS_CHECKED: readonly A11yRule[] = [
  A11yRule.DocumentTitle,
  A11yRule.TitleDisplayed,
  A11yRule.DocumentLanguage,
  A11yRule.Tagged,
  A11yRule.ImageDescription,
  A11yRule.FieldLabel,
  A11yRule.SignatureDescription,
  A11yRule.TabOrder,
  A11yRule.PageText,
  A11yRule.Bookmarks,
];
/** Rules that say something only about a tagged file. */
const TAG_RULES: readonly A11yRule[] = [
  A11yRule.UntaggedPages,
  A11yRule.TableHeaders,
  A11yRule.HeadingOrder,
];
const RULE_ORDER: readonly A11yRule[] = [
  A11yRule.DocumentTitle,
  A11yRule.TitleDisplayed,
  A11yRule.DocumentLanguage,
  A11yRule.Tagged,
  A11yRule.UntaggedPages,
  A11yRule.ImageDescription,
  A11yRule.TableHeaders,
  A11yRule.HeadingOrder,
  A11yRule.FieldLabel,
  A11yRule.SignatureDescription,
  A11yRule.TabOrder,
  A11yRule.PageText,
  A11yRule.Bookmarks,
];
function finding(
  rule: A11yRule,
  severity: A11ySeverity,
  fixes: readonly A11yFix[],
  where: Where = {}
): A11yFinding {
  const page = where.page ?? null;
  const target = where.target ?? null;
  return {
    id: [rule, page ?? 'doc', target ?? ''].join(':'),
    rule,
    severity,
    page,
    target,
    count: where.count ?? 1,
    fixes,
    blockedFixes: where.blocked ?? [],
  };
}

function hasText(value: unknown): boolean {
  return (
    (value instanceof PdfString || value instanceof PdfHexString) &&
    value.decodeText().trim().length > 0
  );
}

function imageCount(page: PdfPage): number {
  const xobjects = page.resources()?.lookupMaybe('XObject', PdfDict);
  if (!xobjects) return 0;
  let count = 0;
  for (const [, value] of xobjects.rawEntries()) {
    const object = page.context.lookup(value);
    if (object instanceof PdfStream && object.dict.name('Subtype') === 'Image') count++;
  }
  return count;
}

function pageHasText(page: PdfPage): boolean {
  try {
    return extractText(page).glyphs.some(glyph => !glyph.isSpace);
  } catch {
    return true;
  }
}

/** The Figure elements with no text alternative, in reading order. */
function undescribedFigures(doc: PdfDocument): PdfDict[] {
  const root = doc.catalog.lookupMaybe('StructTreeRoot', PdfDict);
  if (!root) return [];
  const found: PdfDict[] = [];
  const seen = new Set<PdfDict>();
  const stack: PdfDict[] = [root];
  for (let visited = 0; stack.length && visited < MAX_ELEMENTS; visited++) {
    const node = stack.pop()!;
    if (seen.has(node)) continue;
    seen.add(node);
    if (
      node.name('S') === 'Figure' &&
      !hasText(node.lookup('Alt')) &&
      !hasText(node.lookup('ActualText'))
    ) {
      found.push(node);
    }
    const kids = node.lookup('K');
    const list = kids instanceof PdfArray ? kids.asArray() : kids ? [kids] : [];
    for (let index = list.length - 1; index >= 0; index--) {
      const kid = doc.context.lookupMaybe(list[index], PdfDict);
      if (kid && kid.name('Type') !== 'OBJR' && kid.name('Type') !== 'MCR') stack.push(kid);
    }
  }
  return found;
}

function pageIndexOf(doc: PdfDocument, element: PdfDict): number | null {
  const ref = element.get('Pg');
  if (!(ref instanceof PdfRef)) return null;
  const index = doc.getPages().findIndex(page => page.ref.objectNumber === ref.objectNumber);
  return index < 0 ? null : index;
}

/**
 * The PDF library's accessibility checker, put into the panel's terms, with the checks the
 * library leaves out added from its public API: each form field and signature on its page, images
 * on untagged pages, pages with no text (scans) and bookmarks. Findings carry the fixes that can
 * be written into the file as it is; describing an image needs a tagged figure, and marking one
 * as decoration is not possible yet. An untagged file can be tagged from its page content unless
 * it is signed or encrypted (see `applyBatch`).
 */
export class LibraryAccessibilityChecker implements PdfAccessibilityChecker {
  async check(bytes: Uint8Array): Promise<A11yReport> {
    const doc = await PdfDocument.load(bytes, { updateMetadata: false });
    const library = checkAccessibility(doc);
    const failed = new Set(library.findings.map(item => item.rule));
    const count = (rule: AccessibilityRule): number =>
      library.findings.filter(item => item.rule === rule).length;
    const severity = (rule: AccessibilityRule): A11ySeverity =>
      library.findings.find(item => item.rule === rule)?.severity === FindingSeverity.Warning
        ? A11ySeverity.Warning
        : A11ySeverity.Error;
    const tagged =
      !failed.has(AccessibilityRule.NotMarked) && !failed.has(AccessibilityRule.NoStructureTree);
    const facts = documentFacts(doc);
    const findings: A11yFinding[] = [];

    if (failed.has(AccessibilityRule.NoTitle)) {
      findings.push(
        finding(A11yRule.DocumentTitle, severity(AccessibilityRule.NoTitle), [A11yFix.SetTitle])
      );
    } else if (failed.has(AccessibilityRule.TitleNotDisplayed)) {
      findings.push(finding(A11yRule.TitleDisplayed, A11ySeverity.Warning, [A11yFix.ShowTitle]));
    }
    if (failed.has(AccessibilityRule.NoLanguage)) {
      findings.push(
        finding(A11yRule.DocumentLanguage, severity(AccessibilityRule.NoLanguage), [
          A11yFix.SetLanguage,
        ])
      );
    }
    if (!tagged) {
      findings.push(
        facts.blocked
          ? finding(A11yRule.Tagged, A11ySeverity.Error, [], { blocked: [A11yFix.TagDocument] })
          : finding(A11yRule.Tagged, A11ySeverity.Error, [A11yFix.TagDocument])
      );
    } else {
      library.findings
        .filter(item => item.rule === AccessibilityRule.UntaggedPage && item.page !== undefined)
        .slice(0, A11Y_MAX_PER_RULE)
        .forEach(item =>
          findings.push(
            finding(A11yRule.UntaggedPages, A11ySeverity.Error, [], { page: item.page })
          )
        );
      undescribedFigures(doc)
        .slice(0, A11Y_MAX_PER_RULE)
        .forEach((figure, index) =>
          findings.push(
            finding(A11yRule.ImageDescription, A11ySeverity.Error, [A11yFix.ImageDescription], {
              page: pageIndexOf(doc, figure),
              target: `${index + 1}`,
              blocked: [A11yFix.MarkDecoration],
            })
          )
        );
      const tables = count(AccessibilityRule.TableWithoutHeaders);
      if (tables) {
        findings.push(finding(A11yRule.TableHeaders, A11ySeverity.Warning, [], { count: tables }));
      }
      if (failed.has(AccessibilityRule.HeadingLevelSkipped)) {
        findings.push(
          finding(A11yRule.HeadingOrder, A11ySeverity.Warning, [], {
            count: count(AccessibilityRule.HeadingLevelSkipped),
          })
        );
      }
    }

    for (const field of PdfForm.of(doc).getFields()) {
      if (field.alternateName?.trim() || !field.widgets.length) continue;
      const signature = field.type === SIGNATURE_FIELD;
      findings.push(
        finding(
          signature ? A11yRule.SignatureDescription : A11yRule.FieldLabel,
          A11ySeverity.Error,
          [signature ? A11yFix.SignatureDescription : A11yFix.FieldLabel],
          { page: field.widgets[0].pageIndex ?? null, target: field.name }
        )
      );
    }

    const tabOrderPages = count(AccessibilityRule.TabOrderNotStructure);
    if (tabOrderPages) {
      findings.push(
        finding(A11yRule.TabOrder, A11ySeverity.Warning, [A11yFix.TabOrder], {
          count: tabOrderPages,
        })
      );
    }

    const pageCount = doc.getPageCount();
    const pagesChecked = Math.min(pageCount, A11Y_MAX_PAGES);
    for (let index = 0; index < pagesChecked; index++) {
      const page = doc.getPage(index);
      const images = imageCount(page);
      if (images && !tagged) {
        findings.push(
          finding(A11yRule.ImageDescription, A11ySeverity.Warning, [], {
            page: index,
            count: images,
            blocked: [A11yFix.ImageDescription, A11yFix.MarkDecoration],
          })
        );
      }
      if (images && !pageHasText(page)) {
        findings.push(finding(A11yRule.PageText, A11ySeverity.Warning, [], { page: index }));
      }
      if (index % YIELD_EVERY_PAGES === YIELD_EVERY_PAGES - 1) await yieldToUi();
    }

    if (pageCount >= A11Y_BOOKMARK_PAGES && !readOutline(doc).items.length) {
      findings.push(finding(A11yRule.Bookmarks, A11ySeverity.Info, []));
    }

    const failedRules = new Set(findings.map(item => item.rule));
    const checked = RULE_ORDER.filter(
      rule => ALWAYS_CHECKED.includes(rule) || (tagged && TAG_RULES.includes(rule))
    );
    return {
      findings,
      checked,
      passed: checked.filter(rule => !failedRules.has(rule)),
      pagesChecked,
      pageCount,
      document: facts,
    };
  }

  async applyBatch(bytes: Uint8Array, request: A11yBatchRequest): Promise<A11yBatchResult> {
    const doc = await PdfDocument.load(bytes, { updateMetadata: false });
    const tagging = applyBatchTo(doc, request);
    return { bytes: await doc.save({ mode: SaveMode.Auto, addDefaultPage: false }), tagging };
  }

  async applyFix(bytes: Uint8Array, request: A11yFixRequest): Promise<Uint8Array> {
    const value = request.value.trim();
    const doc = await PdfDocument.load(bytes, { updateMetadata: false });
    const needValue = (): string => {
      if (!value) throw new Error('This fix needs a value');
      return value;
    };
    switch (request.fix) {
      case A11yFix.SetTitle:
        doc.setTitle(needValue(), { showInWindowTitleBar: true });
        break;
      case A11yFix.ShowTitle: {
        const title = doc.getTitle()?.trim();
        if (!title) throw new Error('The document has no title to show');
        doc.setTitle(title, { showInWindowTitleBar: true });
        break;
      }
      case A11yFix.SetLanguage:
        doc.setLanguage(needValue());
        break;
      case A11yFix.FieldLabel:
      case A11yFix.SignatureDescription: {
        const field = PdfForm.of(doc).getField(request.finding.target ?? '');
        if (!field) throw new Error('The field is no longer in the document');
        field.dict.set('TU', PdfString.fromText(needValue()));
        break;
      }
      case A11yFix.ImageDescription: {
        const figure = undescribedFigures(doc)[Number(request.finding.target) - 1];
        if (!figure) throw new Error('The image is no longer in the document');
        figure.set('Alt', PdfString.fromText(needValue()));
        break;
      }
      case A11yFix.TabOrder:
        for (const page of doc.getPages()) {
          if (page.node.lookupMaybe('Annots', PdfArray)?.size()) {
            page.node.set('Tabs', PdfName.of('S'));
          }
        }
        break;
      default:
        throw new Error('This fix cannot be applied');
    }
    return doc.save({ mode: SaveMode.Auto, addDefaultPage: false });
  }
}
