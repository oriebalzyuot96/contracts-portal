import { inject, Injectable } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library';
import { OcrBatchStage } from '../../../../../ocr/enums/ocr-batch-stage.enum';
import { OcrLanguage } from '../../../../../ocr/enums/ocr-language.enum';
import type { OcrPageResult } from '../../../../../ocr/models/ocr-page-result.model';
import { OCR_PAGE_SOURCE } from '../../../../../ocr/services/ocr-pdf-pages.service';
import { OcrService } from '../../../../../ocr/services/ocr.service';
import { editPdfPages } from '../../../../pdf-page-ops';
import { TextFontFile } from '../../../../enums/text-replace-text-font-file.enum';
import { TEXT_FONT_LOADER } from '../../../text-replace/text-font-loader.token';
import { ocrTextOverlays } from '../../ocr-text-layer';

/**
 * Puts an invisible text layer on a PDF held in memory (for example pictures just turned into
 * pages), without the editor: every page is read in the background, one at a time, and the text
 * is written over the page picture in one edit. Returns the new file; the input is not changed.
 */
@Injectable()
export class OcrPdfBytesService {
  private readonly ocr = inject(OcrService);
  private readonly source = inject(OCR_PAGE_SOURCE);
  private readonly fonts = inject(TEXT_FONT_LOADER);

  async addTextLayer(bytes: Uint8Array, language: OcrLanguage): Promise<Uint8Array> {
    const document = await PdfDocument.load(bytes);
    const sizes = document.getPages().map(page => {
      const box = page.getCropBox();
      return { width: box.width, height: box.height };
    });
    const results = new Map<number, OcrPageResult>();
    const session = await this.source.open(bytes);
    try {
      const summary = await this.ocr.start({
        pages: sizes.map((_, index) => index),
        options: { language, photo: true },
        render: page => session.render(page),
        onPage: (page, result) => void results.set(page, result),
      }).result;
      if (summary.stage === OcrBatchStage.Failed) throw summary.error ?? new Error('OCR failed');
    } finally {
      session.close();
      this.ocr.release();
    }
    const font = await this.fonts(TextFontFile.Sans);
    const items = [...results.entries()].flatMap(([page, result]) => ocrTextOverlays(page, result, sizes[page], font));
    return items.length ? (await editPdfPages(bytes, { kind: 'overlay', items })).bytes : bytes;
  }
}
