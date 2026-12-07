/**
 * An inline picture for the Data stream: the PICF header and an OfficeArt FBSE record holding a
 * PNG or JPEG BLIP ([MS-DOC] 2.9.192, [MS-ODRAW] 2.2.32). Other formats are not written.
 */
import type { FlowImage } from '../export/flow';
import { ByteSink } from './write-bytes';

const PICF_SIZE = 68;
const MM_SHAPE = 0x64;
const FBSE = 0xf007;
const FBSE_BODY = 36;
const MAX_TWIPS = 32767;
const TWIPS_PER_PX = 15;

interface BlipKind {
  btype: number;
  recType: number;
  instance: number;
}

const KINDS: Record<string, BlipKind> = {
  'image/png': { btype: 6, recType: 0xf01e, instance: 0x6e0 },
  'image/jpeg': { btype: 5, recType: 0xf01d, instance: 0x46a },
};

/** Appends the picture to `data` and returns its offset, or -1 when its format is not written. */
export function pictureRecord(data: ByteSink, image: FlowImage, widthPx: number, heightPx: number): number {
  const kind = KINDS[image.type];
  if (!kind) return -1;
  const at = data.length;
  const blipLen = 16 + 1 + image.bytes.length;
  const fbseLen = FBSE_BODY + 8 + blipLen;
  const total = PICF_SIZE + 8 + fbseLen;
  data.u32(total).u16(PICF_SIZE).u16(MM_SHAPE);
  data.raw(new Array(20).fill(0));
  data.u16(Math.min(MAX_TWIPS, Math.round(widthPx * TWIPS_PER_PX)));
  data.u16(Math.min(MAX_TWIPS, Math.round(heightPx * TWIPS_PER_PX)));
  data.u16(1000).u16(1000);
  data.raw(new Array(PICF_SIZE - 36).fill(0));
  data.u16(0x0002 | (kind.btype << 4)).u16(FBSE).u32(fbseLen);
  data.u8(kind.btype).u8(kind.btype).raw(new Array(16).fill(0)).u16(0xff).u32(8 + blipLen).u32(1).u32(0).u8(0).u8(0).u16(0);
  data.u16(kind.instance << 4).u16(kind.recType).u32(blipLen);
  data.raw(new Array(16).fill(0)).u8(0xff).raw(image.bytes);
  return at;
}
