/// <reference lib="webworker" />
import { PdfOperationResultKind } from '../enums/pdf-operation-kind.enum';
import { runPdfOperation } from './pdf-operations';
import type { PdfWorkerRequest } from '../types/worker-pdf-operations.types';

addEventListener('message', async (event: MessageEvent<PdfWorkerRequest>) => {
  const { id, request } = event.data;
  try {
    const result = await runPdfOperation(request);
    const transfer =
      result.kind === PdfOperationResultKind.Bytes ? [result.bytes.buffer as ArrayBuffer] : [];
    postMessage({ id, result }, transfer);
  } catch (error) {
    postMessage({ id, error: { name: (error as Error).name, message: (error as Error).message } });
  }
});
