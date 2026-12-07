import { WordConvertStage } from '../../../pdf-to-word/enums/word-convert-stage.enum';
import { WORD_MIME, WORD_PROGRESS_MS, WORD_RESULT_MS } from '../../constants/word-download.constants';
import { PdfImportFailure } from '../../enums/pdf-import-failure.enum';
import type { WordDownloadSteps } from '../../models/word-download-steps.model';
import { PdfImportError } from '../../pdf-import-error';

export const wordFileName = (name: string): string => `${(name || 'document').replace(/\.(pdf|docx?)$/i, '')}.docx`;

/**
 * Builds a Word copy of the shown PDF and saves it, telling the person at every step: the page or
 * picture being worked on, the file being put together, and whether it was saved or failed.
 */
export async function downloadWordCopy(steps: WordDownloadSteps): Promise<boolean> {
  steps.notify('PDF_EDITOR_WORD_STARTING', undefined, WORD_PROGRESS_MS);
  try {
    const pages = await steps.pages((stage, done, total) =>
      steps.notify(
        stage === WordConvertStage.Pictures ? 'PDF_EDITOR_WORD_PICTURES' : 'PDF_EDITOR_WORD_PAGES',
        { done, total },
        WORD_PROGRESS_MS
      )
    );
    steps.notify('PDF_EDITOR_WORD_BUILDING', undefined, WORD_PROGRESS_MS);
    const bytes = await steps.build(pages);
    steps.save(bytes, wordFileName(steps.fileName), WORD_MIME);
    steps.notify('PDF_EDITOR_WORD_DONE', undefined, WORD_RESULT_MS);
    return true;
  } catch (error) {
    const tooLarge = error instanceof PdfImportError && error.failure === PdfImportFailure.TooLarge;
    steps.notify(tooLarge ? 'PDF_EDITOR_WORD_TOO_LARGE' : 'PDF_EDITOR_WORD_FAILED', undefined, WORD_RESULT_MS);
    return false;
  }
}
