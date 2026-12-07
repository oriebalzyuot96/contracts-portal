/**
 * Producers for deferred pictures. Only these small wrappers are in the initial bundle; the
 * renderers load on first use (charts and SmartArt on the main thread, pictures in a worker).
 */
import { PictureJob, PictureResult } from './picture-job';
import { Producer } from './deferred';
import type { DocxPackage } from '../package';

let worker: Worker | null | undefined;
let jobs = 0;
const waiting = new Map<number, (blob: Blob | null) => void>();

function pictureWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('./picture.worker', import.meta.url), { type: 'module' });
    worker.addEventListener('message', (e: MessageEvent<PictureResult>) => {
      waiting.get(e.data.id)?.(e.data.blob);
      waiting.delete(e.data.id);
    });
    worker.addEventListener('error', () => {
      // A broken worker falls back to drawing on the main thread.
      worker = null;
      for (const done of waiting.values()) done(null);
      waiting.clear();
    });
  } catch {
    worker = null;
  }
  return worker;
}

async function renderInPlace(bytes: Uint8Array, w: number, h: number): Promise<Blob | null> {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const m = await import('./picture');
  return m.renderPicture(bytes, w, h);
}

/** EMF, WMF or TIFF picture data, recognised by its bytes. */
export function pictureProducer(pkg: DocxPackage, path: string): Producer {
  return async (w, h) => {
    const bytes = await pkg.bytes(path);
    if (!bytes) return null;
    const wk = pictureWorker();
    if (!wk) return renderInPlace(bytes, w, h);
    const id = ++jobs;
    const job: PictureJob = { id, bytes, widthPx: w, heightPx: h };
    const blob = await new Promise<Blob | null>((resolve) => {
      waiting.set(id, resolve);
      wk.postMessage(job);
    });
    return blob ?? (worker === null ? renderInPlace(bytes, w, h) : null);
  };
}

const svgBlob = (svg: string | null) => (svg ? new Blob([svg], { type: 'image/svg+xml' }) : null);

/** A DrawingML chart part (c:chartSpace). */
export function chartProducer(pkg: DocxPackage, path: string, theme: Document | null): Producer {
  return async (w, h) => {
    const xml = await pkg.text(path);
    if (!xml) return null;
    const m = await import('./chart');
    return svgBlob(m.chartSvg(xml, theme, w, h));
  };
}

/**
 * A SmartArt diagram, drawn from its pre-rendered drawing part. The data part names the drawing
 * part through dsp:dataModelExt/@relId, a relationship of the part that holds the diagram.
 */
export function diagramProducer(pkg: DocxPackage, owner: string, dataPath: string, theme: Document | null): Producer {
  return async (w, h) => {
    const data = await pkg.text(dataPath);
    const relId = data?.match(/dataModelExt[^>]*\brelId="([^"]+)"/)?.[1];
    const rels = await pkg.rels(owner);
    const drawings = rels.filter((r) => r.type.endsWith('/diagramDrawing'));
    const rel = drawings.find((r) => r.id === relId) ?? (drawings.length === 1 ? drawings[0] : undefined);
    if (!rel) return null;
    const xml = await pkg.text(pkg.resolveTarget(owner, rel.target));
    if (!xml) return null;
    const m = await import('./smartart');
    return svgBlob(m.diagramSvg(xml, theme, w, h));
  };
}
