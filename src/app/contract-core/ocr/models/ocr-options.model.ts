import { OcrDigitStyle } from '../enums/ocr-digit-style.enum';
import { OcrLanguage } from '../enums/ocr-language.enum';

export interface OcrOptions {
  readonly language: OcrLanguage;
  /** Longest side, in pixels, of the copy used to find text lines. */
  readonly detectionSide?: number;
  readonly deskew?: boolean;
  /** The picture is a photo of a page (uneven light): even out the light before reading. */
  readonly photo?: boolean;
  /** A sideways or upside-down picture is turned upright first; the result is then in the turned picture's space. */
  readonly autoTurn?: boolean;
  /** A photo taken at an angle is flattened to the page first (picture files only). */
  readonly straighten?: boolean;
  /** Send the picture the result is in (flattened, straightened, turned) back with the result. */
  readonly returnImage?: boolean;
  /** Digits as read (default), or all Latin, or all Arabic-Indic. */
  readonly digits?: OcrDigitStyle;
  /** Remove Arabic diacritics from the text (they stay in the picture). */
  readonly stripTashkeel?: boolean;
  /** Remove the elongation stroke from Arabic words. */
  readonly stripKashida?: boolean;
  /** One reading per line: the second-language passes for mixed lines are skipped, so a page takes far less time. */
  readonly fast?: boolean;
}
