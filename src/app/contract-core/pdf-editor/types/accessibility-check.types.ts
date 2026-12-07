import type { AutoTagWarning } from '@contract-core/pdf-library/accessibility/autotag';
import type { A11yFix } from '../enums/accessibility-check-a11y-fix.enum';
import type { A11yRule } from '../enums/accessibility-check-a11y-rule.enum';
import type { A11yScript } from '../enums/accessibility-check-a11y-script.enum';
import type { A11ySeverity } from '../enums/accessibility-check-a11y-severity.enum';
import type { A11yTagBlock } from '../enums/accessibility-check-a11y-tag-block.enum';

export interface A11yFinding {
  /** Stable across re-checks of the same document, so focus can return to it. */
  readonly id: string;
  readonly rule: A11yRule;
  readonly severity: A11ySeverity;
  /** The page the finding is on (0-based); null when it concerns the whole document. */
  readonly page: number | null;
  /** What the finding is about: a field's name, or a figure's place among the undescribed ones. */
  readonly target: string | null;
  /** How many things the finding covers (images on a page, pages, tables). */
  readonly count: number;
  /** What the panel can do about it, most useful first. */
  readonly fixes: readonly A11yFix[];
  /** Fixes that would help but cannot be written into this file yet; shown as unavailable. */
  readonly blockedFixes: readonly A11yFix[];
}

/** What the check learned about the file itself, for defaults and for refusing a rewrite. */
export interface A11yDocumentFacts {
  /** The language the file declares (/Lang); null when it declares none. */
  readonly language: string | null;
  /** The script most of the text of the first pages is in. */
  readonly script: A11yScript;
  readonly title: string | null;
  /** Why the file must not be rewritten (signed, encrypted); null when it may be. */
  readonly blocked: A11yTagBlock | null;
}

export interface A11yReport {
  readonly findings: readonly A11yFinding[];
  /** Every rule that was checked. */
  readonly checked: readonly A11yRule[];
  /** The checked rules with no finding. */
  readonly passed: readonly A11yRule[];
  readonly pagesChecked: number;
  readonly pageCount: number;
  readonly document: A11yDocumentFacts;
}

export interface A11yFixRequest {
  readonly fix: A11yFix;
  readonly finding: A11yFinding;
  /** The text typed for the fix (a title, a language tag, a label, a description). */
  readonly value: string;
}

/** Several safe fixes written into the file at once, so they are one change in the history. */
export interface A11yBatchRequest {
  /** The language to declare; null leaves the file's own. */
  readonly language: string | null;
  /** Tell viewers to show the title instead of the file name. */
  readonly showTitle: boolean;
  /** Tag the file from its page content. */
  readonly tag: boolean;
  /** The title to write while tagging when the file has none; null lets the first heading be it. */
  readonly title: string | null;
}

/** Things the tagger did that a person may want to look at, grouped by kind. */
export interface A11yTagNotice {
  readonly code: AutoTagWarning;
  readonly count: number;
}

/** What tagging did, in the terms the panel tells people. */
export interface A11yTagSummary {
  /** Structure elements created (headings, paragraphs, lists, tables, figures...). */
  readonly elements: number;
  /** Pages with no text (scans), 0-based: they need text recognition before they can be read. */
  readonly ocrPages: readonly number[];
  /** The page (0-based) of each image still without a description, in reading order. */
  readonly figurePages: readonly number[];
  readonly warnings: readonly A11yTagNotice[];
  readonly bookmarks: number;
  readonly language: string;
  readonly title: string | null;
}

export interface A11yBatchResult {
  readonly bytes: Uint8Array;
  /** Present when the batch tagged the file. */
  readonly tagging: A11yTagSummary | null;
}

/** An image left without a description after tagging, and the finding that describes it. */
export interface A11yPendingFigure {
  readonly page: number;
  /** The finding with the image's description fix; null when the check did not list it. */
  readonly findingId: string | null;
}

/** The accessibility checker behind the panel, and the fixes it can write into a file. */
export interface PdfAccessibilityChecker {
  check(bytes: Uint8Array): Promise<A11yReport>;
  applyFix(bytes: Uint8Array, request: A11yFixRequest): Promise<Uint8Array>;
  /** Throws an `A11yTagError` when tagging was asked for and cannot be done. */
  applyBatch(bytes: Uint8Array, request: A11yBatchRequest): Promise<A11yBatchResult>;
}

export interface A11yGroup {
  readonly severity: A11ySeverity;
  readonly findings: readonly A11yFinding[];
}
