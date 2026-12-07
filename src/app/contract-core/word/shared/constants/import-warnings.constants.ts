import { TranslationKey } from '../../core/i18n/translation-key';
import { DocImportWarning } from '../../engine/doc/import-warning.enum';

/** The phrase each import warning adds to the notice shown after opening a file. */
export const IMPORT_WARNING_KEYS: Readonly<Record<DocImportWarning, TranslationKey>> = {
  [DocImportWarning.TextBoxUnplaced]: 'WORD_EDITOR_IMPORT_TEXT_BOX_UNPLACED',
  [DocImportWarning.TextBoxGeometry]: 'WORD_EDITOR_IMPORT_TEXT_BOX_GEOMETRY',
  [DocImportWarning.ShapeNotConverted]: 'WORD_EDITOR_IMPORT_SHAPE_NOT_CONVERTED',
  [DocImportWarning.PictureNotConverted]: 'WORD_EDITOR_IMPORT_PICTURE_NOT_CONVERTED',
  [DocImportWarning.EmbeddedObject]: 'WORD_EDITOR_IMPORT_EMBEDDED_OBJECT',
  [DocImportWarning.MacrosDropped]: 'WORD_EDITOR_IMPORT_MACROS_DROPPED',
  [DocImportWarning.ContentTypesRebuilt]: 'WORD_EDITOR_IMPORT_CONTENT_TYPES_REBUILT',
};
