import type { LinearizationProblemCode } from '../enums/linearize-linearization-problem-code.enum';

export interface LinearizeOptions {
  /** Rewrite a signed file anyway (its signatures stop validating). Default false. */
  allowBreakingSignatures?: boolean;
  /** Keep one copy of identical fonts, images and other resources. Default true. */
  dedupe?: boolean;
}

/** The linearization parameter dictionary (ISO 32000-1 table F.1). */
export interface LinearizationParameters {
  /** /L: the file length the dictionary was written for. */
  length: number;
  /** /H: offset and length of the primary hint stream. */
  hintOffset: number;
  hintLength: number;
  /** /O: object number of the first page. */
  firstPageObject: number;
  /** /E: offset of the end of the first page. */
  endOfFirstPage: number;
  /** /N: number of pages. */
  pageCount: number;
  /** /T: offset of the white-space before the first entry of the main cross-reference table. */
  mainXrefEntryOffset: number;
}

export interface LinearizationProblem {
  code: LinearizationProblemCode;
  message: string;
  /** 0-based page the problem is about. */
  page?: number;
  expected?: number;
  actual?: number;
}

export interface LinearizationCheck {
  /** True when the file has a parameter dictionary, /L matches its length and no problem was found. */
  linearized: boolean;
  parameters: LinearizationParameters | null;
  problems: LinearizationProblem[];
}

/** One page as the page offset hint table describes it (values absolute, not deltas). */
export interface PageHint {
  /** Objects of the page, its page object first; they have consecutive object numbers. */
  objectCount: number;
  /** Bytes from the page's page object to the next page's. */
  length: number;
  /** Shared object identifiers (indices into the shared object hint table). */
  sharedIdentifiers: number[];
  contentOffset: number;
  contentLength: number;
}

/** One group of the shared object hint table. */
export interface SharedGroupHint {
  length: number;
  objectCount: number;
}

/** What the hint stream says (ISO 32000-1 F.4.1 and F.4.2). Offsets are as if the hint stream were absent. */
export interface HintTables {
  /** Offset of the first page's page object. */
  firstPageOffset: number;
  pages: PageHint[];
  /** Object number of the first object of the shared objects section (0 when there is none). */
  firstSharedObject: number;
  /** Offset of the shared objects section (0 when there is none). */
  firstSharedOffset: number;
  /** Groups of the table that describe the first page's objects. */
  firstPageGroupCount: number;
  groups: SharedGroupHint[];
}
