import { type MetadataEdit } from '../models/document-properties-metadata-edit.model';
import type { CleanupEdit } from './page-cleanup.types';
import type { ImagePageItem, ImagePageOptions } from '@contract-core/pdf-library/types/tools-image-pages.types';
import type { PdfRect } from '../models/geometry-pdf-rect.model';
import type { TextEraseReport } from './text-replace.types';
import type { SignatureLayout } from './page-ops-signature-layout.types';
import type { PageOverlay } from '../models/page-ops-page-overlay.model';

/** One change to the pages of the open PDF. Pages are 0-based. */
export type PageEdit =
  /** `pages` turns several pages in one edit; `page` is then the one shown afterwards. */
  | {
      readonly kind: 'rotate';
      readonly page: number;
      readonly degrees: 90 | -90 | 180;
      readonly pages?: readonly number[];
    }
  | { readonly kind: 'move'; readonly page: number; readonly to: number }
  | { readonly kind: 'delete'; readonly page: number }
  | {
      readonly kind: 'signatures';
      readonly layout: SignatureLayout | string;
      readonly addFields: boolean;
      /** Where the page goes (0-based); at the end when left out. */
      readonly at?: number;
    }
  /** `report` counts the lines whose old text could not be removed from the file (only covered). */
  | {
      readonly kind: 'overlay';
      readonly items: readonly PageOverlay[];
      readonly report?: TextEraseReport;
    }
  | { readonly kind: 'blank'; readonly after: number }
  /** Every page of another PDF, inserted at `at`; `pages` is how many it has. */
  | {
      readonly kind: 'insertPdf';
      readonly at: number;
      readonly bytes: Uint8Array;
      readonly pages: number;
    }
  /** Pictures as new pages from `at`, each on a page of the chosen size; one undo step. */
  | {
      readonly kind: 'insertImages';
      readonly at: number;
      readonly images: readonly ImagePageItem[];
      readonly options: ImagePageOptions;
    }
  /** A copy of a page, right after it. */
  | { readonly kind: 'duplicate'; readonly page: number }
  /**
   * Pages replaced by a picture of themselves, the same size: whatever was hidden or blacked out
   * on them is gone from the file for good (true redaction), not only covered.
   */
  | {
      readonly kind: 'flatten';
      readonly items: readonly { readonly page: number; readonly png: Uint8Array }[];
    }
  /**
   * What lies under each box (shown-page points) removed from the page content, not covered, and
   * the box drawn in its place as a black vector rectangle.
   */
  | {
      readonly kind: 'redact';
      readonly items: readonly { readonly page: number; readonly rect: PdfRect }[];
    }
  /** Top-level bookmarks added after the document's own ones, each opening its page (0-based). */
  | {
      readonly kind: 'outline';
      readonly entries: readonly { readonly title: string; readonly page: number }[];
    }
  /** Sticky notes already in the file: their words changed, or marked resolved or open again. */
  | {
      readonly kind: 'noteState';
      readonly items: readonly {
        readonly page: number;
        /** Position in the page's /Annots array. */
        readonly index: number;
        readonly text?: string;
        readonly resolved?: boolean;
      }[];
    }
  /** The whole document replaced (a version restored, or the optimised file). */
  | {
      readonly kind: 'replace';
      readonly bytes: Uint8Array;
      readonly label: string;
      /** The page count of `bytes`; fields on pages past it go away with them. */
      readonly pages?: number;
    }
  /** Blank pages removed, pages cropped, or pages put on another page size. */
  | CleanupEdit
  /** Document properties changed, or the identifying ones removed. */
  | MetadataEdit;
