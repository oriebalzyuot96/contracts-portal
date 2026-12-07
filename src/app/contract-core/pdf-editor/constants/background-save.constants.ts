import { InjectionToken } from '@angular/core';
import { PdfWorkerClient } from '@contract-core/pdf-library';
import type { BackgroundThresholds, PdfWorkerPorts } from '../types/background-save.types';
import {
  BACKGROUND_SAVE_BYTE_THRESHOLD,
  BACKGROUND_SAVE_PAGE_THRESHOLD,
} from './background-save-thresholds';

/** From this size on, load, save and copy run in the worker. */
export const BACKGROUND_THRESHOLDS: BackgroundThresholds = {
  pages: BACKGROUND_SAVE_PAGE_THRESHOLD,
  bytes: BACKGROUND_SAVE_BYTE_THRESHOLD,
};

/** The library's worker client: a real Web Worker where the browser has them, else inline. */
export const PDF_WORKER_PORTS = new InjectionToken<PdfWorkerPorts>('PDF_WORKER_PORTS', {
  providedIn: 'root',
  factory: () => ({
    worker: () => (typeof Worker === 'undefined' ? null : new PdfWorkerClient()),
    inline: () => new PdfWorkerClient(null),
  }),
});
