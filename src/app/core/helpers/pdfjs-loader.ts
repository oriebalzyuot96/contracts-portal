import type * as PdfjsModule from 'pdfjs-dist';

export type PdfjsLib = typeof PdfjsModule;
export type PdfjsViewerModule = typeof import('pdfjs-dist/web/pdf_viewer.mjs');

type FeatureMembers = { readonly [member: string]: unknown };
type FeatureGlobal = FeatureMembers & { readonly prototype?: FeatureMembers };
type FeatureHost = { readonly [name: string]: FeatureGlobal | undefined };
type Probe = (g: FeatureHost) => boolean;

const fn = (value: unknown): boolean => typeof value === 'function';

/**
 * Language features the modern pdf.js build, its worker and its viewer call without checking
 * first. A browser that lacks any of them gets the legacy build, which brings its own polyfills.
 */
export const MODERN_PDFJS_FEATURES: Readonly<Record<string, Probe>> = {
  'Promise.try': g => fn(g.Promise?.try),
  'Promise.withResolvers': g => fn(g.Promise?.withResolvers),
  'Map.prototype.getOrInsert': g => fn(g.Map?.prototype?.getOrInsert),
  'Map.prototype.getOrInsertComputed': g => fn(g.Map?.prototype?.getOrInsertComputed),
  'Math.sumPrecise': g => fn(g.Math?.sumPrecise),
  'Uint8Array.fromBase64': g => fn(g.Uint8Array?.fromBase64),
  'Uint8Array.prototype.toBase64': g => fn(g.Uint8Array?.prototype?.toBase64),
  'ArrayBuffer.prototype.transferToFixedLength': g =>
    fn(g.ArrayBuffer?.prototype?.transferToFixedLength),
  'Set.prototype.intersection': g => fn(g.Set?.prototype?.intersection),
  'RegExp.escape': g => fn(g.RegExp?.escape),
  'URL.parse': g => fn(g.URL?.parse),
  'Iterator.prototype.toArray': g => fn(g.Iterator?.prototype?.toArray),
  'Iterator.prototype.take': g => fn(g.Iterator?.prototype?.take),
  'Array.prototype.toReversed': g => fn(g.Array?.prototype?.toReversed),
  'Array.prototype.findLast': g => fn(g.Array?.prototype?.findLast),
  structuredClone: g => fn(g.structuredClone),
  'Response.prototype.bytes': g => fn(g.Response?.prototype?.bytes),
  'Blob.prototype.bytes': g => fn(g.Blob?.prototype?.bytes),
};

export function missingModernPdfjsFeatures(g: unknown = globalThis): string[] {
  return Object.entries(MODERN_PDFJS_FEATURES)
    .filter(([, probe]) => {
      try {
        return !probe(g as FeatureHost);
      } catch {
        return true;
      }
    })
    .map(([name]) => name);
}

let legacy: boolean | undefined;

/** Keeps a successful load for good, but forgets a failed one so the next call tries again. */
export function memoizeUntilRejected<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () =>
    (pending ??= load().catch(error => {
      pending = undefined;
      throw error;
    }));
}

const CHUNK_LOAD_FAILURE =
  /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError/i;

/** True when a failure came from the network (the browser is offline or a code chunk did not load), not from the file. */
export function isConnectionFailure(error: unknown, online: boolean = navigator.onLine): boolean {
  if (!online) return true;
  const e = error as { name?: unknown; message?: unknown } | null | undefined;
  return CHUNK_LOAD_FAILURE.test(`${e?.name ?? ''} ${e?.message ?? ''}`);
}

export function usesLegacyPdfjs(): boolean {
  return (legacy ??= missingModernPdfjsFeatures().length > 0);
}

class BundledWorkerUrl {
  constructor(readonly url: URL) {}
}

/**
 * The builder bundles a worker as a hashed `.js` file (the servers do not serve `.mjs`) only for the
 * literal `new Worker(new URL(...))`, matched by name. This local `Worker` captures that URL without
 * starting one: pdf.js must start its own per document, since a shared `workerPort` is torn down
 * for every document when any one of them is destroyed.
 */
function pdfjsWorkerSrc(legacyBuild: boolean): string {
  const Worker = BundledWorkerUrl;
  const bundled = legacyBuild
    ? new Worker(new URL('./pdfjs-worker/legacy.worker', import.meta.url))
    : new Worker(new URL('./pdfjs-worker/modern.worker', import.meta.url));
  return bundled.url.href;
}

/** The pdf.js build this browser can run, with its matching worker set. Loaded once. */
export const loadPdfjs = memoizeUntilRejected<PdfjsLib>(() =>
  (usesLegacyPdfjs()
    ? import('pdfjs-dist/legacy/build/pdf.mjs')
    : import('pdfjs-dist/build/pdf.mjs')
  ).then(module => {
    const pdfjs = ((module as { default?: PdfjsLib }).default ?? module) as PdfjsLib;
    pdfjs.GlobalWorkerOptions.workerSrc ||= pdfjsWorkerSrc(usesLegacyPdfjs());
    return pdfjs;
  })
);

/** The viewer components matching {@link loadPdfjs}; they read the library from `globalThis.pdfjsLib`. */
export const loadPdfjsViewer = memoizeUntilRejected<PdfjsViewerModule>(() =>
  loadPdfjs().then(pdfjs => {
    (globalThis as { pdfjsLib?: PdfjsLib }).pdfjsLib = pdfjs;
    return usesLegacyPdfjs()
      ? import('pdfjs-dist/legacy/web/pdf_viewer.mjs')
      : import('pdfjs-dist/web/pdf_viewer.mjs');
  })
);
