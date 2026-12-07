/** FontDescriptor entries of an embedded font, and the PDF/A CIDSet. */
import type { PdfContext } from '../../context';
import { PdfNumber, type PdfDict } from '../../objects';
import type { SfntFont } from './sfnt';

const FLAG_FIXED_PITCH = 1;
const FLAG_SERIF = 2;
const FLAG_SYMBOLIC = 4;
const FLAG_ITALIC = 64;

export function buildFontDescriptor(context: PdfContext, font: SfntFont, name: string): PdfDict {
  const s = 1000 / font.head.unitsPerEm;
  const os2 = font.os2;
  const italicAngle = font.post?.italicAngle ?? 0;
  let flags = FLAG_SYMBOLIC;
  if (font.post?.isFixedPitch) flags |= FLAG_FIXED_PITCH;
  const familyClass = (os2?.familyClass ?? 0) >> 8;
  if (familyClass >= 1 && familyClass <= 7) flags |= FLAG_SERIF;
  if ((os2 && os2.fsSelection & 1) || font.head.macStyle & 2 || italicAngle !== 0)
    flags |= FLAG_ITALIC;
  const ascent = font.hhea.ascender;
  let capHeight = os2?.capHeight;
  if (!capHeight) {
    const box = font.glyphBox(font.glyphForCodePoint(0x48));
    capHeight = box ? box.yMax : Math.round(ascent * 0.7);
  }
  const weight = os2?.weightClass || 400;
  const r = (v: number) => Math.round(v * s);
  const dict = context.obj({
    Type: 'FontDescriptor',
    FontName: name,
    Flags: flags,
    FontBBox: [r(font.head.xMin), r(font.head.yMin), r(font.head.xMax), r(font.head.yMax)],
    ItalicAngle: Math.round(italicAngle * 100) / 100,
    Ascent: r(ascent),
    Descent: r(font.hhea.descender),
    CapHeight: r(capHeight),
    StemV: Math.round(50 + (weight / 65) ** 2),
  });
  if (os2?.xHeight) dict.set('XHeight', PdfNumber.of(r(os2.xHeight)));
  return dict;
}

/** The CIDSet stream bytes: bit 7 of byte 0 is CID 0, and so on (ISO 32000 table 124). */
export function cidSetBytes(cids: Iterable<number>): Uint8Array {
  let max = 0;
  const list = [...cids];
  for (const cid of list) max = Math.max(max, cid);
  const out = new Uint8Array((max >> 3) + 1);
  for (const cid of list) out[cid >> 3] |= 0x80 >> (cid & 7);
  return out;
}
