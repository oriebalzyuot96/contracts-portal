/**
 * Whole-file operations, written to run the same in a Web Worker (see `pdf.worker.ts`) or on the
 * page: each takes bytes and returns bytes or plain data, so the buffers can be transferred
 * instead of copied.
 */
import { PdfDocument } from '../document';
import { PdfOperationKind, PdfOperationResultKind } from '../enums/pdf-operation-kind.enum';
import { SaveMode } from '../enums/save-mode.enum';
import { degrees } from '../graphics';
import type { PdfOperation, PdfOperationResult } from '../types/worker-pdf-operations.types';
import { scanPageInk, type PageInk } from '../tools/page-ink';

const OPEN = { ignoreEncryption: true, updateMetadata: false } as const;

const bytesResult = (bytes: Uint8Array): PdfOperationResult => ({
  kind: PdfOperationResultKind.Bytes,
  bytes,
});

/** A page that cannot be read is reported as having content, so it is never taken for blank. */
function inkOf(doc: PdfDocument, index: number, whole: boolean): PageInk {
  try {
    return scanPageInk(doc.getPage(index), index, whole);
  } catch {
    return { index, width: 0, height: 0, marks: [], annotations: 0, saturated: true, bounds: null };
  }
}

export async function runPdfOperation(request: PdfOperation): Promise<PdfOperationResult> {
  switch (request.op) {
    case PdfOperationKind.PageCount:
      return {
        kind: PdfOperationResultKind.Count,
        count: (await PdfDocument.load(request.bytes, OPEN)).getPageCount(),
      };
    case PdfOperationKind.Info: {
      const doc = await PdfDocument.load(request.bytes, OPEN);
      return {
        kind: PdfOperationResultKind.Info,
        info: {
          pages: doc.getPageCount(),
          title: doc.getTitle(),
          author: doc.getAuthor(),
          encrypted: doc.isEncrypted,
          repairs: doc.repairs,
          sizes: doc
            .getPages()
            .map(page => ({ ...page.getSize(), rotation: page.getRotation().angle })),
        },
      };
    }
    case PdfOperationKind.Extract: {
      const source = await PdfDocument.load(request.bytes, OPEN);
      const target = await PdfDocument.create();
      for (const copy of await target.copyPages(source, request.pages)) target.addPage(copy);
      return bytesResult(await target.save());
    }
    case PdfOperationKind.Merge: {
      const target = await PdfDocument.create();
      for (const file of request.files) {
        const source = await PdfDocument.load(file.bytes, OPEN);
        for (const copy of await target.copyPages(source, file.pages ?? source.getPageIndices()))
          target.addPage(copy);
      }
      return bytesResult(await target.save());
    }
    case PdfOperationKind.Rotate: {
      const doc = await PdfDocument.load(request.bytes, OPEN);
      for (const index of request.pages) {
        const page = doc.getPage(index);
        page.setRotation(degrees((((page.getRotation().angle + request.by) % 360) + 360) % 360));
      }
      return bytesResult(await doc.save({ mode: request.mode ?? SaveMode.Auto }));
    }
    case PdfOperationKind.Remove: {
      const doc = await PdfDocument.load(request.bytes, OPEN);
      for (const index of [...request.pages].sort((a, b) => b - a)) doc.removePage(index);
      return bytesResult(await doc.save());
    }
    case PdfOperationKind.PageInk: {
      const doc = await PdfDocument.load(request.bytes, OPEN);
      return {
        kind: PdfOperationResultKind.Ink,
        pages: request.pages.map(index => inkOf(doc, index, request.whole === true)),
      };
    }
    case PdfOperationKind.Optimize: {
      const doc = await PdfDocument.load(request.bytes, OPEN);
      return bytesResult(await doc.save({ useObjectStreams: true, addDefaultPage: false }));
    }
  }
}

/** Whole buffers a request carries, which can be transferred to the worker instead of copied. */
export function transferablesOf(request: PdfOperation): ArrayBuffer[] {
  const buffers: ArrayBuffer[] = [];
  const add = (bytes: Uint8Array) => {
    const whole = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
    if (whole && bytes.buffer instanceof ArrayBuffer && !buffers.includes(bytes.buffer))
      buffers.push(bytes.buffer);
  };
  if ('bytes' in request) add(request.bytes);
  if (request.op === PdfOperationKind.Merge) request.files.forEach(file => add(file.bytes));
  return buffers;
}

export type { PdfInfo, PdfOperation, PdfOperationResult } from '../types/worker-pdf-operations.types';
