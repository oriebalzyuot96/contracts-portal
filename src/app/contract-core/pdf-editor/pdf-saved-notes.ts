import { PdfDocument } from '@contract-core/pdf-library';
import { getAnnotations } from '@contract-core/pdf-library/interactive';
import { AnnotationSubtype } from '@contract-core/pdf-library/enums/interactive-annotation-subtype.enum';
import { dictText } from '@contract-core/pdf-library/interactive/shared';
import type { SavedNote } from './models/saved-notes-saved-note.model';
/** The sticky notes of the document, in page order; pop-ups and other annotations are left out. */
export async function readSavedNotes(bytes: Uint8Array): Promise<SavedNote[]> {
  const doc = await PdfDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  return getAnnotations(doc)
    .filter(info => info.subtype === AnnotationSubtype.Text)
    .map(info => ({
      page: info.pageIndex,
      index: info.index,
      text: info.contents ?? '',
      resolved: dictText(info.dict, 'State') === 'Completed',
    }));
}
