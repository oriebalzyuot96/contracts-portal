import { OcrRegionKind } from '../../../../../../ocr/enums/ocr-region-kind.enum';
import type { TranslationKey } from '../../../../../core/i18n/translation-key';

/** Widest backing store of the preview canvas, in pixels: twice the dialog's width, for sharp screens. */
export const OCR_OVERLAY_MAX_WIDTH = 1040;

export const OCR_OVERLAY_KIND_KEYS: Readonly<Record<OcrRegionKind, TranslationKey>> = {
  [OcrRegionKind.Text]: 'WORD_EDITOR_OCR_REGION_TEXT',
  [OcrRegionKind.Table]: 'WORD_EDITOR_OCR_REGION_TABLE',
  [OcrRegionKind.Chart]: 'WORD_EDITOR_OCR_REGION_CHART',
  [OcrRegionKind.Shape]: 'WORD_EDITOR_OCR_REGION_SHAPE',
  [OcrRegionKind.Image]: 'WORD_EDITOR_OCR_REGION_IMAGE',
};

export const OCR_OVERLAY_STAMP_KEY: TranslationKey = 'WORD_EDITOR_OCR_REGION_STAMP';
