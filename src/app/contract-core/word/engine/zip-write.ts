import type JSZip from '../lib/jszip/jszip.min.js';
import { ZipJob, ZipPart, ZipResult } from './zip-job';

let worker: Worker | null | undefined;
let jobs = 0;
const waiting = new Map<number, (blob: Blob | null) => void>();

function zipWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./zip.worker', import.meta.url), { type: 'module' });
    worker.addEventListener('message', (e: MessageEvent<ZipResult>) => {
      waiting.get(e.data.id)?.(e.data.blob);
      waiting.delete(e.data.id);
    });
    worker.addEventListener('error', () => {
      worker = null;
      for (const done of waiting.values()) done(null);
      waiting.clear();
    });
  } catch {
    worker = null;
  }
  return worker;
}

async function collectParts(zip: JSZip): Promise<ZipPart[]> {
  const names = Object.keys(zip.files).filter(p => !zip.files[p].dir);
  return Promise.all(
    names.map(async name => {
      const data = await zip.files[name].async('arraybuffer');
      return { name, data };
    })
  );
}

function generateOnMain(zip: JSZip, mimeType: string): Promise<Blob> {
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType });
}

/**
 * Deflates a flushed package into a blob. DEFLATE runs in a worker when one can be started, so
 * the page stays responsive during autosave; a missing or broken worker uses the main thread.
 */
export async function zipToBlob(zip: JSZip, mimeType: string): Promise<Blob> {
  const wk = zipWorker();
  if (!wk) return generateOnMain(zip, mimeType);
  let files: ZipPart[];
  try {
    files = await collectParts(zip);
  } catch {
    return generateOnMain(zip, mimeType);
  }
  const id = ++jobs;
  const job: ZipJob = { id, files, mimeType };
  const blob = await new Promise<Blob | null>(resolve => {
    waiting.set(id, resolve);
    try {
      wk.postMessage(
        job,
        files.map(f => f.data)
      );
    } catch {
      waiting.delete(id);
      resolve(null);
    }
  });
  return blob ?? generateOnMain(zip, mimeType);
}
