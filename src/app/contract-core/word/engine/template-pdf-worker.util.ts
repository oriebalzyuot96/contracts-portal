import { HUGE_DOC_PAGES } from '../../shared/doc-scale.constants';
import { templateToPdf, type TemplatePdf, type TemplateToPdfOptions, type TemplateValue } from './template-to-pdf';
import type { TemplatePdfWorkerRequest, TemplatePdfWorkerResponse } from './template-pdf.worker';

/** Large templates export off the main thread when supported. */
const WORKER_MIN_BYTES = 900_000;

let seq = 0;
let worker: Worker | null = null;

function pool(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    worker ??= new Worker(new URL('./template-pdf.worker', import.meta.url), { type: 'module' });
    return worker;
  } catch {
    return null;
  }
}

function shouldUseWorker(docx: ArrayBuffer | Uint8Array, pageHint?: number): boolean {
  const bytes = docx.byteLength;
  if (bytes < WORKER_MIN_BYTES) return false;
  if (pageHint !== undefined && pageHint >= HUGE_DOC_PAGES) return true;
  return bytes >= WORKER_MIN_BYTES * 2;
}

/**
 * Runs `templateToPdf` in a worker for large documents; falls back to the main thread when workers
 * are unavailable or the file is small. Raster pages still need main-thread DOM copies, so options
 * should not request image mode from the worker path.
 */
export async function templateToPdfOffThread(
  docx: ArrayBuffer | Uint8Array,
  values: readonly TemplateValue[],
  options: TemplateToPdfOptions = {},
  pageHint?: number
): Promise<TemplatePdf> {
  const master = docx instanceof Uint8Array ? docx.slice() : new Uint8Array(docx.slice(0));
  const w = shouldUseWorker(master, pageHint) ? pool() : null;
  if (!w) return templateToPdf(master, values, options);

  const id = ++seq;
  const workerCopy = master.slice();
  return new Promise<TemplatePdf>((resolve, reject) => {
    const onMessage = (event: MessageEvent<TemplatePdfWorkerResponse>) => {
      const msg = event.data;
      if (msg.id !== id) return;
      w.removeEventListener('message', onMessage);
      if (msg.type === 'fail') {
        reject(new Error(msg.message));
        return;
      }
      resolve({
        bytes: msg.bytes,
        report: msg.report,
        complete: msg.complete,
        unfilled: msg.unfilled,
      });
    };
    w.addEventListener('message', onMessage);
    const payload: TemplatePdfWorkerRequest = {
      type: 'export',
      id,
      docx: workerCopy,
      values,
      options,
    };
    w.postMessage(payload, [workerCopy.buffer]);
  }).catch(() => templateToPdf(master, values, options));
}