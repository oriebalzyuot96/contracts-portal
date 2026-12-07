import { InjectionToken } from '@angular/core';
import {
  compareDocuments,
  CompareErrorCode,
  CompareSide,
  CompareWarningCode,
  PdfCompareError,
  TextChangeKind,
} from '@contract-core/pdf-library/compare';
import type {
  ChangeSide,
  CompareResult,
  NormalizeOptions,
  PageQuad,
} from '@contract-core/pdf-library/compare';
import { apply, quadBounds, viewMatrix } from '@contract-core/pdf-library/content/geometry';
import { PdfDocument } from '@contract-core/pdf-library/document';
import { PdfEncryptedError } from '@contract-core/pdf-library/errors';
import type { PageView } from '../../types/compare-versions-compare-library.adapter.types';
import { CompareVersionsError } from './compare-versions.error';
import type {
  CompareLibrary,
  CompareSettings,
  PageBox,
  VersionChange,
  VersionChangeSide,
  VersionComparison,
} from '../../types/compare-versions.types';
import { CompareChangeKind } from '../../enums/compare-versions-compare-change-kind.enum';
import { CompareFailure } from '../../enums/compare-versions-compare-failure.enum';
import { CompareNote } from '../../enums/compare-versions-compare-note.enum';
import { VersionSide } from '../../enums/compare-versions-version-side.enum';

const KINDS: Readonly<Record<TextChangeKind, CompareChangeKind>> = {
  [TextChangeKind.Added]: CompareChangeKind.Added,
  [TextChangeKind.Removed]: CompareChangeKind.Removed,
  [TextChangeKind.Changed]: CompareChangeKind.Changed,
};

const STRICT_ARABIC: NormalizeOptions = {
  foldCompatibility: false,
  stripTashkeel: false,
  stripTatweel: false,
  unifyAlef: false,
  unifyDigits: false,
};

function normalizeOf(settings: CompareSettings): NormalizeOptions {
  return {
    ...(settings.foldArabicVariants ? {} : STRICT_ARABIC),
    ignoreCase: settings.ignoreCase,
    ignorePunctuation: settings.ignorePunctuation,
  };
}

function pageViews(doc: PdfDocument): PageView[] {
  return doc.getPages().map(page => {
    const box = page.getCropBox();
    const rotation = page.getRotation().angle;
    const sideways = Math.abs(Math.round(rotation / 90)) % 2 === 1;
    return {
      matrix: viewMatrix(box, rotation),
      size: sideways
        ? { width: box.height, height: box.width }
        : { width: box.width, height: box.height },
    };
  });
}

function boxOf(quad: PageQuad, views: readonly PageView[]): PageBox | null {
  const view = views[quad.pageIndex];
  if (!view) return null;
  const bounds = quadBounds(quad.quad.map(point => apply(view.matrix, point.x, point.y)));
  return {
    pageIndex: quad.pageIndex,
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
  };
}

function sideOf(
  side: ChangeSide | undefined,
  views: readonly PageView[]
): VersionChangeSide | undefined {
  if (!side) return undefined;
  const boxes = side.quads
    .map(quad => boxOf(quad, views))
    .filter((box): box is PageBox => box !== null);
  return { pageIndex: side.pageIndex, text: side.text, boxes };
}

function notesOf(result: CompareResult): CompareNote[] {
  const notes = new Set<CompareNote>();
  for (const warning of result.warnings) {
    notes.add(
      warning.code === CompareWarningCode.DiffBudgetExceeded
        ? CompareNote.Approximate
        : CompareNote.IncompleteText
    );
  }
  return [...notes];
}

function toComparison(
  result: CompareResult,
  earlier: readonly PageView[],
  later: readonly PageView[]
): VersionComparison {
  const changes = result.changes.map((change, index): VersionChange => {
    const anchorOnEarlier = change.anchorSide === CompareSide.Before;
    const anchor = change.anchor ? boxOf(change.anchor, anchorOnEarlier ? earlier : later) : null;
    return {
      index,
      kind: KINDS[change.kind],
      earlier: sideOf(change.before, earlier),
      later: sideOf(change.after, later),
      ...(anchor
        ? { anchor, anchorSide: anchorOnEarlier ? VersionSide.Earlier : VersionSide.Later }
        : {}),
    };
  });
  const { summary } = result;
  return {
    changes,
    summary: {
      identical: summary.identical,
      changeCount: summary.changeCount,
      wordsAdded: summary.wordsAdded,
      wordsRemoved: summary.wordsRemoved,
      pagesChanged: summary.pagesChanged,
      pagesAdded: summary.pagesAdded,
      pagesRemoved: summary.pagesRemoved,
      pagesMoved: summary.pagesMoved,
    },
    notes: notesOf(result),
    earlierPages: earlier.map(view => view.size),
    laterPages: later.map(view => view.size),
  };
}

function failureOf(error: unknown): CompareFailure {
  if (error instanceof PdfEncryptedError) return CompareFailure.Protected;
  if (error instanceof PdfCompareError) {
    return error.code === CompareErrorCode.Encrypted
      ? CompareFailure.Protected
      : CompareFailure.TooLong;
  }
  return CompareFailure.Unreadable;
}

/** The comparison of `core/pdf/compare`, with its highlights turned into shown-page boxes. */
export const LIBRARY_COMPARE: CompareLibrary = {
  async compare(earlier, later, settings) {
    try {
      const before = await PdfDocument.load(earlier, { updateMetadata: false });
      const after = await PdfDocument.load(later, { updateMetadata: false });
      const result = await compareDocuments(before, after, { normalize: normalizeOf(settings) });
      return toComparison(result, pageViews(before), pageViews(after));
    } catch (error) {
      throw new CompareVersionsError(failureOf(error));
    }
  },
};

export const PDF_COMPARE_LIBRARY = new InjectionToken<CompareLibrary | null>(
  'PDF_COMPARE_LIBRARY',
  { providedIn: 'root', factory: () => LIBRARY_COMPARE }
);
