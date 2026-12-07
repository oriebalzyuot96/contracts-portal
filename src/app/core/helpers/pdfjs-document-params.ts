export const PDFJS_ASSETS_BASE = '/assets/pdfjs';
export const PDFJS_IMAGES_PATH = `${PDFJS_ASSETS_BASE}/images/`;

export function pdfjsRangeChunkSize(isMobile: boolean): number {
  return isMobile ? 262144 : 524288;
}

export function getPdfjsDocumentResourceUrls() {
  const base = PDFJS_ASSETS_BASE;
  return {
    cMapUrl: `${base}/cmaps/`,
    cMapPacked: true as const,
    standardFontDataUrl: `${base}/standard_fonts/`,
    wasmUrl: `${base}/wasm/`,
    iccUrl: `${base}/iccs/`,
    useWasm: true as const,
  };
}

export function buildPdfjsGetDocumentBase(isMobile: boolean) {
  return {
    disableAutoFetch: true as const,
    disableStream: true as const,
    rangeChunkSize: pdfjsRangeChunkSize(isMobile),
    useSystemFonts: true as const,
    verbosity: 0 as const,
    enableXfa: false as const,
    ...getPdfjsDocumentResourceUrls(),
  };
}
