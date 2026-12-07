import type { DocxSourcePage, WordConvertProgress } from '../../pdf-to-word';

/** What a Word download needs from the editor that runs it. */
export interface WordDownloadSteps {
  /** The shown file's name; the copy gets the same name ending in .docx. */
  readonly fileName: string;
  pages(onProgress: WordConvertProgress): Promise<DocxSourcePage[]>;
  build(pages: DocxSourcePage[]): Promise<Uint8Array>;
  save(bytes: Uint8Array, fileName: string, mime: string): void;
  notify(key: string, params?: Record<string, number>, ms?: number): void;
}
