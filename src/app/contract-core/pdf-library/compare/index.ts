export { compareDocuments, comparePlainText, compareTokens, extractPages } from './compare';
export { diffSequences, Interner } from './myers';
export { normalizeWord, splitWords, tokenizePages, tokenizePlainPages } from './tokenize';
export { findMovedPages, hashText, pageHashes } from './page-match';
export { unionQuads } from './changes';
export { CompareErrorCode } from '../enums/compare-error-code.enum';
export { CompareSide } from '../enums/compare-side.enum';
export { CompareWarningCode } from '../enums/compare-warning-code.enum';
export { PageChangeKind } from '../enums/compare-page-change-kind.enum';
export { TextChangeKind } from '../enums/compare-text-change-kind.enum';
export { PdfCompareError } from './compare.errors';
export { COMPARE_LIMITS } from '../constants/compare.constants';
export type {
  ChangeSide,
  CompareOptions,
  CompareResult,
  CompareSummary,
  CompareToken,
  CompareWarning,
  DiffOptions,
  DiffResult,
  DocumentTokens,
  MatchRun,
  MovedPage,
  NormalizeOptions,
  PageQuad,
  PageStatus,
  PlainPage,
  TextChange,
} from '../types/compare.types';
