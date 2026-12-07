import { MAX_IMAGE_BYTES, MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE } from '../constants/ocr-image-limits.constants';
import { OcrImageFormat } from '../enums/ocr-image-format.enum';
import { OcrImageRejection } from '../enums/ocr-image-rejection.enum';
import { OcrImageRejectedError } from '../errors/ocr-image-rejected.error';
import type { OcrImageInfo } from '../models/ocr-image-info.model';
import { readImageInfo } from './ocr-image-size.util';
import { isTiffSupported } from './ocr-tiff-decode.util';
import { readTiffHeader } from './ocr-tiff-header.util';
import { sniffImageFormat } from './ocr-image-sniff.util';

/**
 * Accepts a picture file only when its bytes say it is a picture the browser can decode and its
 * declared size is sane. Runs before any decoding, so a hostile file never reaches the decoder.
 */
export function validateImageBytes(bytes: Uint8Array): OcrImageInfo {
  if (bytes.length === 0) throw new OcrImageRejectedError(OcrImageRejection.Empty);
  if (bytes.length > MAX_IMAGE_BYTES) throw new OcrImageRejectedError(OcrImageRejection.TooLarge);
  const format = sniffImageFormat(bytes);
  if (!format) throw new OcrImageRejectedError(OcrImageRejection.UnknownFormat);
  const tiff = format === OcrImageFormat.Tiff ? readTiffHeader(bytes) : null;
  if (format === OcrImageFormat.Tiff && tiff && !isTiffSupported(tiff)) throw new OcrImageRejectedError(OcrImageRejection.UnsupportedFormat);
  const info = tiff ? { format, width: tiff.width, height: tiff.height } : readImageInfo(bytes);
  if (!info || info.width < 1 || info.height < 1) throw new OcrImageRejectedError(OcrImageRejection.Corrupt);
  if (info.width > MAX_IMAGE_SIDE || info.height > MAX_IMAGE_SIDE || info.width * info.height > MAX_IMAGE_PIXELS) {
    throw new OcrImageRejectedError(OcrImageRejection.TooManyPixels);
  }
  return info;
}
