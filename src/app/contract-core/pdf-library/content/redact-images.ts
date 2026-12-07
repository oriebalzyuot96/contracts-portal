/**
 * Images under a redaction: removed when covered, otherwise the covered pixels blanked in the
 * image's own colour space (soft mask too) and stored as a new image. Codecs that cannot be
 * re-encoded here (DCT, JPX, JBIG2, CCITT) and colour spaces that cannot be blanked make the image
 * go whole, reported.
 */
import type { ImageHost } from '../types/content-redactor.types';
import { PdfLimitError } from '../errors';
import { decodeStream } from '../filters/decode';
import type { Matrix } from '../graphics';
import { PdfDict, PdfName, PdfNumber, PdfStream } from '../objects';
import { CONTENT_LIMITS } from '../constants/content-4.constants';
import type { Rect } from '../page';
import { PartialImageMode } from '../enums/content-partial-image-mode.enum';
import { apply, pointInRect, quadInsideRect, quadIntersectsRect } from './geometry';
import { blankPixels, hexEncode, imageCodec, sampleLayout } from './image-samples';
import type { ImageEvent } from '../types/content-interpreter.types';
import { DIRECT, expandInlineDict, type ContentOp } from './lexer';
import { plainDict } from './redact-plan';

/** Which pixels of a width x height image drawn with `ctm` fall under a rectangle (pixel footprint included). */
function pixelTest(
  rects: readonly Rect[],
  ctm: Matrix,
  width: number,
  height: number
): (column: number, row: number) => boolean {
  const px = Math.hypot(ctm[0], ctm[1]) / width;
  const py = Math.hypot(ctm[2], ctm[3]) / height;
  const pad = (Math.max(px, py) / 2) * 0.999;
  const grown = rects.map(r => ({
    x: r.x - pad,
    y: r.y - pad,
    width: r.width + 2 * pad,
    height: r.height + 2 * pad,
  }));
  return (column, row) => {
    const p = apply(ctm, (column + 0.5) / width, 1 - (row + 0.5) / height);
    return grown.some(r => pointInRect(p, r));
  };
}

/** Blanks the covered pixels of decoded samples; the count changed, or null when they cannot be blanked. */
function blank(
  dict: PdfDict,
  stream: PdfStream,
  host: ImageHost,
  ctm: Matrix,
  colorSpaces?: PdfDict
): { samples: Uint8Array; count: number } | null {
  const layout = sampleLayout(dict, colorSpaces);
  if (!layout) return null;
  let samples: Uint8Array;
  try {
    samples = decodeStream(stream).slice();
  } catch (error) {
    if (error instanceof PdfLimitError) throw error;
    return null;
  }
  if (
    samples.length <
    Math.ceil((layout.width * layout.components * layout.bpc) / 8) * layout.height
  )
    return null;
  return {
    samples,
    count: blankPixels(samples, layout, pixelTest(host.rects, ctm, layout.width, layout.height)),
  };
}

/** A JPEG image as plain 8-bit RGB samples, when the host can decode it; null otherwise. */
function decodedJpeg(host: ImageHost, event: ImageEvent, dict: PdfDict): PdfStream | null {
  const decodeImage = host.options.decodeImage;
  if (!decodeImage || event.inline || !event.stream) return null;
  const width = dict.number('Width') ?? 0;
  const height = dict.number('Height') ?? 0;
  if (!(width > 0 && height > 0) || width * height > CONTENT_LIMITS.maxImagePixels) return null;
  let jpeg: Uint8Array;
  try {
    jpeg = decodeStream(event.stream);
  } catch (error) {
    if (error instanceof PdfLimitError) throw error;
    return null;
  }
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  const rgb = decodeImage(jpeg, width, height);
  if (!rgb || rgb.length !== width * height * 3) return null;
  const plain = plainDict(host.context, event.stream);
  plain.set('ColorSpace', PdfName.of('DeviceRGB'));
  plain.set('BitsPerComponent', PdfNumber.of(8));
  plain.delete('Decode');
  return PdfStream.plain(plain, rgb.slice(), true);
}

/** The operations that replace the image's `Do` or `BI`, or null to keep it as it is. */
export function redactImage(host: ImageHost, event: ImageEvent): ContentOp[] | null {
  const { rects, report } = host;
  if (!rects.some(r => quadIntersectsRect(event.quad, r))) return null;
  const label = event.name ? `/${event.name}` : 'inline image';
  const remove = (reason?: string): ContentOp[] => {
    report.imagesRemoved++;
    if (reason) report.warnings.push(`${label} removed whole: ${reason}`);
    return [];
  };
  if (rects.some(r => quadInsideRect(event.quad, r))) return remove();
  const dict = event.inline
    ? expandInlineDict(event.inline.dict, host.context)
    : event.stream!.dict;
  const codec = imageCodec(dict);
  const jpeg = codec === 'DCTDecode' ? decodedJpeg(host, event, dict) : null;
  if (codec && !jpeg) {
    report.imagesRemovedUnsupported.push(`${label} (${codec})`);
    return [];
  }
  if (host.options.partialImages === PartialImageMode.Remove) return remove();
  const stream =
    jpeg ?? (event.inline ? PdfStream.encoded(dict, event.inline.data) : event.stream!);
  const blanked = blank(jpeg ? jpeg.dict : dict, stream, host, event.ctm, host.colorSpaces);
  if (!blanked) return remove('its colour space or samples cannot be blanked');
  if (blanked.count === 0) return null;
  report.imagesBlanked++;
  if (event.inline) {
    const inlineDict = new PdfDict(DIRECT);
    for (const [key, value] of event.inline.dict.rawEntries()) {
      if (!['F', 'Filter', 'DP', 'DecodeParms', 'L', 'Length'].includes(key))
        inlineDict.set(key, value);
    }
    inlineDict.set('F', PdfName.of('AHx'));
    return [
      { op: 'BI', operands: [], inline: { dict: inlineDict, data: hexEncode(blanked.samples) } },
    ];
  }
  const imageDict = plainDict(host.context, jpeg ?? event.stream!);
  const smask = dict.lookupMaybe('SMask', PdfStream);
  if (smask) {
    const maskLayout = sampleLayout(smask.dict);
    const samples = maskLayout && !imageCodec(smask.dict) ? decodeStream(smask).slice() : null;
    const expected = maskLayout
      ? Math.ceil((maskLayout.width * maskLayout.components * maskLayout.bpc) / 8) *
        maskLayout.height
      : Infinity;
    if (samples && maskLayout && samples.length >= expected) {
      blankPixels(
        samples,
        { ...maskLayout, blank: new Array<number>(maskLayout.components).fill(0) },
        pixelTest(rects, event.ctm, maskLayout.width, maskLayout.height)
      );
      imageDict.set(
        'SMask',
        host.plan.add(PdfStream.plain(plainDict(host.context, smask), samples, true))
      );
    } else {
      imageDict.delete('SMask');
      report.warnings.push(`${label}: soft mask dropped (it cannot be re-encoded)`);
    }
  }
  if (dict.lookupMaybe('Mask', PdfStream)) {
    imageDict.delete('Mask');
    report.warnings.push(`${label}: stencil mask dropped`);
  }
  const ref = host.plan.add(PdfStream.plain(imageDict, blanked.samples, true));
  return [{ op: 'Do', operands: [host.addXObject('RdI', ref)] }];
}
