import { checkUpload, UPLOAD_RULES } from 'src/app/shared/utils/upload-check.util';
import { loadImage, readImageFile } from './pdf-objects';
import type { ImagePlacing } from './models/image-drop-image-placing.model';
/** The first picture file a paste or a drop carries; null when it carries none. */
export function imageFileOf(data: DataTransfer | null): File | null {
  const files = data?.files ? [...data.files] : [];
  return files.find(file => file.type.startsWith('image/')) ?? null;
}

/** Whether a drag is bringing a picture file (unknown file types count, the drop checks them). */
export function dragCarriesImage(data: DataTransfer | null): boolean {
  if (!data || ![...data.types].includes('Files')) return false;
  const items = data.items ? [...data.items] : [];
  return !items.length || items.some(item => item.kind === 'file' && /^image\//.test(item.type));
}

/**
 * Puts a pasted or dropped picture on the page, centred on `at` when given; a file that is not a
 * picture this editor can write, or too large, is reported on the text ribbon instead.
 */
export async function placeImageFile(
  text: ImagePlacing,
  file: File,
  at?: { page: number; x: number; y: number }
): Promise<boolean> {
  const problem = await checkUpload(file, UPLOAD_RULES.image);
  if (problem) {
    text.dictationError.set(
      problem === 'tooLarge' ? 'PDF_EDITOR_UPLOAD_TOO_LARGE' : 'PDF_EDITOR_INSERT_NOT_IMAGE'
    );
    return false;
  }
  try {
    const src = await readImageFile(file);
    const image = await loadImage(src);
    text.addImage(src, { width: image.naturalWidth, height: image.naturalHeight }, at);
    return true;
  } catch {
    text.dictationError.set('PDF_EDITOR_INSERT_NOT_IMAGE');
    return false;
  }
}
