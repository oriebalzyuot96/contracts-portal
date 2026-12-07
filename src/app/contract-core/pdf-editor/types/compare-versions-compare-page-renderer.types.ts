import type { loadPdfjs } from '../../../core/helpers/pdfjs-loader';

export type PdfjsLib = Awaited<ReturnType<typeof loadPdfjs>>;
export type PdfjsLoadingTask = ReturnType<PdfjsLib['getDocument']>;
export type PdfjsDocument = Awaited<PdfjsLoadingTask['promise']>;
export type PdfjsRenderTask = ReturnType<Awaited<ReturnType<PdfjsDocument['getPage']>>['render']>;
