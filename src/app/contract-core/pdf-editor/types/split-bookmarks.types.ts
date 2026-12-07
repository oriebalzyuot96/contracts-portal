import type {
  PartNameSource,
  SplitPart,
  SplitResult,
  SplitSkipReason,
} from '@contract-core/pdf-library/split';
import type { SplitBlockReason } from '../enums/split-bookmarks-split-block-reason.enum';

export interface SplitSettings {
  /** Outline level that starts parts, from 1 (top-level bookmarks). */
  readonly level: number;
  readonly nameFrom: PartNameSource;
}

/** What splitting needs to know about the open file before offering itself. */
export interface SplitSourceFacts {
  readonly pageCount: number;
  /** How many levels the outline has; 0 when the document has no bookmarks. */
  readonly depth: number;
  readonly blocked: SplitBlockReason | null;
  /** The parts are new files and do not carry the file's digital signatures. */
  readonly signed: boolean;
}

export interface SplitRequest {
  readonly level: number;
  readonly nameFrom: PartNameSource;
  /** Name of the part holding the pages before the first bookmark, in the person's language. */
  readonly frontMatterName: string;
}

/** A part as the preview lists it, with 1-based pages. */
export interface SplitPartPreview {
  readonly index: number;
  readonly fileName: string;
  readonly title: string;
  /** Other bookmarks of the level that start on the same page and share this part. */
  readonly sharedTitles: readonly string[];
  readonly firstPage: number;
  readonly lastPage: number;
  readonly frontMatter: boolean;
}

export interface SplitSkippedPreview {
  readonly title: string;
  readonly reason: SplitSkipReason;
}

/** How far a long piece of work is: `value` of `max`. */
export interface SplitProgress {
  readonly value: number;
  readonly max: number;
}

export interface ZipEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/** The PDF library calls splitting makes; specs replace them to reach every state. */
export interface SplitLibrary {
  inspect(bytes: Uint8Array): Promise<SplitSourceFacts>;
  split(bytes: Uint8Array, request: SplitRequest): Promise<SplitResult>;
  save(part: SplitPart): Promise<Uint8Array>;
  /** Packs files into a ZIP archive, reporting progress from 0 to 1. */
  zip(entries: readonly ZipEntry[], onProgress: (share: number) => void): Promise<Uint8Array>;
}

/** Hands a ZIP archive to the person (a download). */
export type ZipSaver = (bytes: Uint8Array, fileName: string) => void;
