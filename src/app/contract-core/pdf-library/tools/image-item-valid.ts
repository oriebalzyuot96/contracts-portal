import { ImageFormat } from '../enums/image-format.enum';
import type { ImagePageItem } from '../types/tools-image-pages.types';

/** Whether an item can be drawn: known format, bytes, a size and a quarter turn. */
export function imageItemValid(item: ImagePageItem): boolean {
  return (
    (item.format === ImageFormat.Jpeg || item.format === ImageFormat.Png) &&
    item.bytes.length > 0 &&
    item.width > 0 &&
    item.height > 0 &&
    [0, 90, 180, 270].includes(item.turns)
  );
}
