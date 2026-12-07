import { PdfHexString, PdfString, type PdfDocument } from '@contract-core/pdf-library';
import {
  autoTagDocument,
  AutoTagErrorReason,
  isTagged,
  PdfAutoTagError,
  type AutoTagReport,
  type AutoTagWarning,
} from '@contract-core/pdf-library/accessibility/autotag';
import { countScripts } from '@contract-core/pdf-library/accessibility/autotag/script';
import { extractText } from '@contract-core/pdf-library/content';
import { A11yTagError } from './a11y-tag-error';
import type {
  A11yBatchRequest,
  A11yDocumentFacts,
  A11yTagNotice,
  A11yTagSummary,
} from '../../types/accessibility-check.types';
import { A11yScript } from '../../enums/accessibility-check-a11y-script.enum';
import { A11yTagBlock } from '../../enums/accessibility-check-a11y-tag-block.enum';
import { A11yTagFailure } from '../../enums/accessibility-check-a11y-tag-failure.enum';
import { A11Y_SCRIPT_SAMPLE_PAGES } from '../../constants/accessibility-check.constants';
const TAG_FAILURES: Readonly<Record<AutoTagErrorReason, A11yTagFailure>> = {
  [AutoTagErrorReason.AlreadyTagged]: A11yTagFailure.AlreadyTagged,
  [AutoTagErrorReason.ContentTooLarge]: A11yTagFailure.TooLarge,
  [AutoTagErrorReason.Failed]: A11yTagFailure.Failed,
};

function text(value: unknown): string | null {
  if (!(value instanceof PdfString || value instanceof PdfHexString)) return null;
  return value.decodeText().trim() || null;
}

/** The script most letters on the first pages are in; Arabic wins a tie (bilingual contracts). */
function dominantScript(doc: PdfDocument): A11yScript {
  const counts = { arabic: 0, latin: 0 };
  const pages = Math.min(A11Y_SCRIPT_SAMPLE_PAGES, doc.getPageCount());
  for (let index = 0; index < pages; index++) {
    try {
      countScripts(extractText(doc.getPage(index)).text, counts);
    } catch {
      // A page whose text cannot be read says nothing about the script.
    }
  }
  if (!counts.arabic && !counts.latin) return A11yScript.None;
  return counts.arabic >= counts.latin ? A11yScript.Arabic : A11yScript.Latin;
}

/** Why the file must not be rewritten: tagging changes its pages. */
export function tagBlockOf(doc: PdfDocument): A11yTagBlock | null {
  if (doc.isEncrypted) return A11yTagBlock.Encrypted;
  if (doc.isSigned()) return A11yTagBlock.Signed;
  return null;
}

export function documentFacts(doc: PdfDocument): A11yDocumentFacts {
  return {
    language: text(doc.catalog.lookup('Lang')),
    script: dominantScript(doc),
    title: doc.getTitle()?.trim() || null,
    blocked: tagBlockOf(doc),
  };
}

function notices(report: AutoTagReport): A11yTagNotice[] {
  const counts = new Map<AutoTagWarning, number>();
  for (const warning of report.warnings) {
    counts.set(warning.code, (counts.get(warning.code) ?? 0) + 1);
  }
  return [...counts].map(([code, count]) => ({ code, count }));
}

export function tagSummary(report: AutoTagReport): A11yTagSummary {
  return {
    elements: Object.values(report.elements).reduce((sum, count) => sum + (count ?? 0), 0),
    ocrPages: [...report.needsOcr],
    figurePages: report.figures.filter(figure => !figure.alt.trim()).map(figure => figure.page),
    warnings: notices(report),
    bookmarks: report.bookmarksAdded,
    language: report.language,
    title: report.title?.trim() || null,
  };
}

/**
 * Writes the safe fixes into `doc`: the declared language, the title shown by viewers and, when
 * asked, the tags. Tagging is refused for a signed or encrypted file, and a file that is already
 * tagged is never rebuilt; either way an {@link A11yTagError} is thrown before anything changes.
 */
export function applyBatchTo(doc: PdfDocument, request: A11yBatchRequest): A11yTagSummary | null {
  if (request.tag) {
    const blocked = tagBlockOf(doc);
    if (blocked === A11yTagBlock.Signed) throw new A11yTagError(A11yTagFailure.Signed);
    if (blocked) throw new A11yTagError(A11yTagFailure.Encrypted);
    if (isTagged(doc)) throw new A11yTagError(A11yTagFailure.AlreadyTagged);
  }
  const language = request.language?.trim();
  if (language) doc.setLanguage(language);
  const title = doc.getTitle()?.trim();
  if (request.showTitle && title) doc.setTitle(title, { showInWindowTitleBar: true });
  if (!request.tag) return null;
  try {
    const report = autoTagDocument(doc, {
      lang: language || undefined,
      title: request.title?.trim() || undefined,
    });
    return tagSummary(report);
  } catch (error) {
    throw new A11yTagError(
      error instanceof PdfAutoTagError ? TAG_FAILURES[error.reason] : A11yTagFailure.Failed
    );
  }
}
