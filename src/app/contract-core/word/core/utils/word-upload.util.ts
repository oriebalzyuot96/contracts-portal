import { checkUpload, UPLOAD_RULES } from 'src/app/shared/utils/upload-check.util';
import { environment } from 'src/environments/environment';
import { DocxError, DocxErrorReason } from '../../engine/errors';

const MB = 1024 * 1024;

/** Rejects a chosen file that is too large or is not a Word document by its contents, with the engine's error. */
export async function assertWordUpload(file: File): Promise<void> {
  if (file.size > environment.templateWordEditor.maxFileSizeMb * MB) {
    throw new DocxError(DocxErrorReason.TooLarge);
  }
  const problem = await checkUpload(file, UPLOAD_RULES.word);
  if (problem === 'tooLarge') throw new DocxError(DocxErrorReason.TooLarge);
  if (problem) throw new DocxError(DocxErrorReason.NotWord);
}
