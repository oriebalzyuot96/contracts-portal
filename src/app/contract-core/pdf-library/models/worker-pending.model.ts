import type { PdfOperationResult } from '../types/worker-pdf-operations.types';

export interface Pending {
  resolve(result: PdfOperationResult): void;
  reject(error: Error): void;
}
