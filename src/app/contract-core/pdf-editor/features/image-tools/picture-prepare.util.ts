import { readJpegInfo } from '@contract-core/pdf-library/images/jpeg';
import { ImageFormat } from '@contract-core/pdf-library/tools/image-pages';
import { ImageRejection } from '../../enums/image-tools-image-rejection.enum';
import { PictureSource } from '../../enums/image-tools-picture-source.enum';
import type { PictureEncoder, PrepareOutcome } from '../../types/image-tools.types';
import { orientationTurns, readJpegOrientation } from './jpeg-orientation.util';
import { readPngSize, sniffPicture } from './picture-sniff.util';
import { MAX_PICTURE_SIDE, MAX_PICTURE_BYTES } from '../../constants/image-tools-6.constants';

const REDRAW_QUALITY = 0.92;

const rejected = (rejection: ImageRejection): PrepareOutcome => ({
  item: null,
  reduced: false,
  rejection,
});

async function redraw(bytes: Uint8Array, encoder: PictureEncoder): Promise<PrepareOutcome> {
  const drawn = await encoder
    .reencode(bytes, { maxSide: MAX_PICTURE_SIDE, quality: REDRAW_QUALITY })
    .catch(() => null);
  if (!drawn) return rejected(ImageRejection.Unreadable);
  return {
    item: {
      bytes: drawn.bytes,
      format: drawn.format,
      width: drawn.width,
      height: drawn.height,
      turns: 0,
    },
    reduced: drawn.reduced,
    rejection: null,
  };
}

/**
 * A picture file as a page item. A JPEG or PNG within the size limit goes in as it is (a JPEG with
 * the turn its camera recorded, no re-compression); anything else (WebP, a mirrored or oversized
 * picture, a JPEG the PDF cannot hold) is redrawn upright by `encoder`.
 */
export async function preparePicture(
  bytes: Uint8Array,
  encoder: PictureEncoder
): Promise<PrepareOutcome> {
  const source = sniffPicture(bytes);
  if (!source) return rejected(ImageRejection.Unsupported);
  if (bytes.length > MAX_PICTURE_BYTES) return rejected(ImageRejection.TooLarge);
  if (source === PictureSource.Jpeg) {
    try {
      const info = readJpegInfo(bytes);
      const { turns, mirrored } = orientationTurns(readJpegOrientation(bytes));
      if (
        !mirrored &&
        info.bitsPerComponent === 8 &&
        Math.max(info.width, info.height) <= MAX_PICTURE_SIDE
      ) {
        const item = {
          bytes,
          format: ImageFormat.Jpeg,
          width: info.width,
          height: info.height,
          turns,
        };
        return { item, reduced: false, rejection: null };
      }
    } catch {
      return redraw(bytes, encoder);
    }
  }
  if (source === PictureSource.Png) {
    const size = readPngSize(bytes);
    if (size && Math.max(size.width, size.height) <= MAX_PICTURE_SIDE) {
      const item = {
        bytes,
        format: ImageFormat.Png,
        width: size.width,
        height: size.height,
        turns: 0 as const,
      };
      return { item, reduced: false, rejection: null };
    }
  }
  return redraw(bytes, encoder);
}
