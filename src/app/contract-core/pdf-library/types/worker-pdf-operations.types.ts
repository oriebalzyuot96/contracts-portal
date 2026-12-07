import type { PdfOperationKind, PdfOperationResultKind } from '../enums/pdf-operation-kind.enum';
import type { SaveMode } from '../enums/save-mode.enum';
import type { PageInk } from '../tools/page-ink';

export type PdfOperation =
  | { readonly op: PdfOperationKind.PageCount; readonly bytes: Uint8Array }
  | { readonly op: PdfOperationKind.Info; readonly bytes: Uint8Array }
  | {
      readonly op: PdfOperationKind.Extract;
      readonly bytes: Uint8Array;
      readonly pages: readonly number[];
    }
  | {
      readonly op: PdfOperationKind.Merge;
      readonly files: readonly { readonly bytes: Uint8Array; readonly pages?: readonly number[] }[];
    }
  | {
      readonly op: PdfOperationKind.Rotate;
      readonly bytes: Uint8Array;
      readonly pages: readonly number[];
      readonly by: number;
      readonly mode?: SaveMode;
    }
  | {
      readonly op: PdfOperationKind.Remove;
      readonly bytes: Uint8Array;
      readonly pages: readonly number[];
    }
  | { readonly op: PdfOperationKind.Optimize; readonly bytes: Uint8Array }
  | {
      readonly op: PdfOperationKind.PageInk;
      readonly bytes: Uint8Array;
      readonly pages: readonly number[];
      /** Keep the extent of every mark, not only enough marks to tell the page is not blank. */
      readonly whole?: boolean;
    };

export interface PdfInfo {
  pages: number;
  title: string | undefined;
  author: string | undefined;
  encrypted: boolean;
  repairs: readonly string[];
  sizes: { width: number; height: number; rotation: number }[];
}

export type PdfOperationResult =
  | { kind: PdfOperationResultKind.Bytes; bytes: Uint8Array }
  | { kind: PdfOperationResultKind.Count; count: number }
  | { kind: PdfOperationResultKind.Info; info: PdfInfo }
  | { kind: PdfOperationResultKind.Ink; pages: PageInk[] };

/** A request as posted to the worker. */
export interface PdfWorkerRequest {
  id: number;
  request: PdfOperation;
}

/** The worker's answer: a result or an error's name and message. */
export interface PdfWorkerResponse {
  id: number;
  result?: PdfOperationResult;
  error?: { name: string; message: string };
}
