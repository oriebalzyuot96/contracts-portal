import { CompareChangeKind } from '../enums/compare-versions-compare-change-kind.enum';
import { CompareFailure } from '../enums/compare-versions-compare-failure.enum';
import { CompareNote } from '../enums/compare-versions-compare-note.enum';

export const CHANGE_KIND_KEYS: Readonly<Record<CompareChangeKind, string>> = {
  [CompareChangeKind.Added]: 'PDF_EDITOR_CMP_KIND_ADDED',
  [CompareChangeKind.Removed]: 'PDF_EDITOR_CMP_KIND_REMOVED',
  [CompareChangeKind.Changed]: 'PDF_EDITOR_CMP_KIND_CHANGED',
};

export const CHANGE_KIND_ICONS: Readonly<Record<CompareChangeKind, string>> = {
  [CompareChangeKind.Added]: 'add_circle_outline',
  [CompareChangeKind.Removed]: 'remove_circle_outline',
  [CompareChangeKind.Changed]: 'change_circle',
};

export const COMPARE_FAILURE_KEYS: Readonly<Record<CompareFailure, string>> = {
  [CompareFailure.NotPdf]: 'PDF_EDITOR_CMP_FAIL_NOT_PDF',
  [CompareFailure.TooLarge]: 'PDF_EDITOR_CMP_FAIL_TOO_LARGE',
  [CompareFailure.Protected]: 'PDF_EDITOR_CMP_FAIL_PROTECTED',
  [CompareFailure.TooLong]: 'PDF_EDITOR_CMP_FAIL_TOO_LONG',
  [CompareFailure.Unreadable]: 'PDF_EDITOR_CMP_FAIL_UNREADABLE',
  [CompareFailure.NoDocument]: 'PDF_EDITOR_CMP_FAIL_NO_DOCUMENT',
};

export const COMPARE_NOTE_KEYS: Readonly<Record<CompareNote, string>> = {
  [CompareNote.Approximate]: 'PDF_EDITOR_CMP_NOTE_APPROXIMATE',
  [CompareNote.IncompleteText]: 'PDF_EDITOR_CMP_NOTE_INCOMPLETE',
};

/** Changes listed in the panel; the rest are reached with next and previous. */
export const LISTED_CHANGES = 200;
