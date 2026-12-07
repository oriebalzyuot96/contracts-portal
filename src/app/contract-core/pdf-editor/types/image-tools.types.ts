import type { ImageFormat, ImagePageItem } from '@contract-core/pdf-library/tools/image-pages';
import type { EmbeddedImage } from '@contract-core/pdf-library/tools/extract-images';
import type { PageEdit } from './page-ops-page-edit.types';
import type { ImageExportFormat } from '../enums/image-tools-image-export-format.enum';
import type { ImageRejection } from '../enums/image-tools-image-rejection.enum';
import type { RangeProblem } from '../enums/image-tools-range-problem.enum';

export type QuarterTurns = 0 | 90 | 180 | 270;

/** A chosen picture, ready to become a page. */
export interface PreparedPicture {
  readonly id: string;
  readonly name: string;
  /** The page item with the turn the file itself needs (its camera orientation). */
  readonly item: ImagePageItem;
  /** Turns the person added, clockwise. */
  readonly userTurns: QuarterTurns;
  readonly previewUrl: string;
  /** The picture was reduced to the size limit. */
  readonly reduced: boolean;
  readonly fileBytes: number;
}

export interface PictureRejected {
  readonly name: string;
  readonly reason: ImageRejection;
}

export interface ReencodeRequest {
  readonly maxSide: number;
  readonly quality: number;
}

export interface ReencodedPicture {
  readonly bytes: Uint8Array;
  readonly format: ImageFormat;
  readonly width: number;
  readonly height: number;
  readonly reduced: boolean;
}

/** Redraws a picture upright and within a size, in the browser (the part that needs a canvas). */
export interface PictureEncoder {
  reencode(bytes: Uint8Array, request: ReencodeRequest): Promise<ReencodedPicture | null>;
}

export interface PageRasterRequest {
  /** Pixels per PDF point. */
  readonly scale: number;
  readonly format: ImageExportFormat;
  /** 0..1, for JPG. */
  readonly quality: number;
}

export interface PageRaster {
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export interface PageRasterSession {
  readonly pageCount: number;
  /** The size of a page in PDF points. */
  pageSize(pageIndex: number): Promise<{ width: number; height: number }>;
  render(pageIndex: number, request: PageRasterRequest): Promise<PageRaster>;
  close(): void;
}

/** Draws pages of a PDF as pictures, one at a time. */
export interface PageRasterizer {
  open(bytes: Uint8Array): Promise<PageRasterSession>;
}

/** Hands a file to the person (a download). */
export type FileSaver = (bytes: Uint8Array, fileName: string, mime: string) => void;

/** Puts the page edit through the editor, so it is one step of its history. */
export type PageEditor = (edit: PageEdit) => Promise<boolean>;

export interface RangeParse {
  /** 0-based pages of each file, in the order typed; null when the text cannot be used. */
  readonly groups: readonly (readonly number[])[] | null;
  readonly problem: RangeProblem | null;
  /** The part of the text that caused the problem. */
  readonly token: string;
}

export interface SplitFilePlan {
  readonly index: number;
  /** 1-based first and last page shown to the person. */
  readonly firstPage: number;
  readonly lastPage: number;
  readonly pages: readonly number[];
  readonly fileName: string;
}

export interface SplitSettings {
  readonly ranges: string;
  readonly every: number;
  readonly pattern: string;
}

export interface NameContext {
  readonly name: string;
  readonly n: number;
  readonly total: number;
  readonly firstPage: number;
  readonly lastPage: number;
}

export interface ToolProgress {
  readonly value: number;
  readonly max: number;
}

export interface ListedImage {
  readonly image: EmbeddedImage;
  readonly label: string;
  /** Preview address; empty until drawn, or when it cannot be. */
  readonly thumbnail: string;
}

export interface ExportSettings {
  readonly format: ImageExportFormat;
  readonly quality: number;
  readonly dpi: number;
}

export interface PrepareOutcome {
  readonly item: ImagePageItem | null;
  readonly reduced: boolean;
  readonly rejection: ImageRejection | null;
}

export interface RasterScale {
  readonly scale: number;
  /** The resolution asked for would make too large a picture, so it was lowered. */
  readonly limited: boolean;
}
