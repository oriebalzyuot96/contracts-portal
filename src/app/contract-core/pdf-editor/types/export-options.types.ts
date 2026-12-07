import type { PdfDocument } from '@contract-core/pdf-library';
import type { DocumentLanguage } from '../enums/export-options-document-language.enum';
import type { ExportBlockReason } from '../enums/export-options-export-block-reason.enum';
import type { ExportOption } from '../enums/export-options-export-option.enum';

export interface AccessibleExportSettings {
  readonly language: DocumentLanguage;
  readonly title: string;
}

export interface ExportRequest {
  readonly options: ReadonlySet<ExportOption>;
  readonly accessible: AccessibleExportSettings;
}

export interface ExportResult {
  readonly bytes: Uint8Array;
  readonly before: number;
  readonly after: number;
  readonly applied: readonly ExportOption[];
}

/** What the open file already says about itself. */
export interface ExportInspection {
  readonly title: string;
  readonly language: string;
  readonly tagged: boolean;
  readonly blocked: ExportBlockReason | null;
}

/**
 * The parts of an export the PDF library has to do itself. Each is optional: an option is offered
 * only when the library supplies its hook.
 */
export interface PdfExportLibraryHooks {
  /** Builds the structure tree and marks the content, so screen readers get a reading order. */
  tagDocument?(doc: PdfDocument, settings: AccessibleExportSettings): Promise<void> | void;
  /** Rewrites a saved file linearized ("fast web view"). */
  linearize?(bytes: Uint8Array): Promise<Uint8Array>;
  /** Re-encodes large pictures for a smaller file; without it only the file structure is packed. */
  recodeImage?: ImageRecoder;
}

/** Runs a size reduction off the main thread; null when it should run inline. */
export interface ExportBackgroundRunner {
  shouldRun(bytes: Uint8Array): boolean;
  optimize(bytes: Uint8Array): Promise<Uint8Array>;
}

/** A picture re-encoded smaller, with its new size in pixels. */
export interface RecodedImage {
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/** Re-encodes a JPEG with its longest side at most `maxSide`; null when it cannot. */
export type ImageRecoder = (
  bytes: Uint8Array,
  width: number,
  height: number,
  maxSide: number,
  quality: number
) => Promise<RecodedImage | null>;

export interface ShrinkReport {
  readonly compressedStreams: number;
  readonly recodedImages: number;
}
