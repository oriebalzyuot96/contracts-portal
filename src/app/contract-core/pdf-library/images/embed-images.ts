/** Turns PNG and JPEG files into image XObjects of a document. */
import type { PdfContext, PdfLiteral } from '../context';
import { PdfHexString, PdfStream } from '../objects';
import { readJpegInfo } from './jpeg';
import { PdfImage } from './pdf-image';
import { decodePng } from './png';

/** Bytes from a byte array, an ArrayBuffer or a base64 string (a data URL is fine). */
export function toBytes(input: Uint8Array | ArrayBuffer | string): Uint8Array {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  const binary = atob(input.replace(/^data:[^,]*,/, '').replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function embedPngImage(
  context: PdfContext,
  input: Uint8Array | ArrayBuffer | string
): Promise<PdfImage> {
  const png = await decodePng(toBytes(input));
  const colorSpace: PdfLiteral =
    typeof png.colorSpace === 'string'
      ? png.colorSpace
      : [
          'Indexed',
          'DeviceRGB',
          png.colorSpace.hival,
          PdfHexString.fromBytes(png.colorSpace.indexed),
        ];
  const smask = png.alpha
    ? context.register(
        context.flateStream(png.alpha, {
          Type: 'XObject',
          Subtype: 'Image',
          Width: png.width,
          Height: png.height,
          ColorSpace: 'DeviceGray',
          BitsPerComponent: 8,
        })
      )
    : undefined;
  const dict = {
    Type: 'XObject',
    Subtype: 'Image',
    Width: png.width,
    Height: png.height,
    ColorSpace: colorSpace,
    BitsPerComponent: png.bitsPerComponent,
    SMask: smask,
  };
  const stream = png.predictor
    ? PdfStream.encoded(
        context.obj({
          ...dict,
          Filter: 'FlateDecode',
          DecodeParms: {
            Predictor: 15,
            Colors: png.predictor.colors,
            BitsPerComponent: png.bitsPerComponent,
            Columns: png.predictor.columns,
          },
        }),
        png.samples
      )
    : context.flateStream(png.samples, dict);
  return new PdfImage(context.register(stream), png.width, png.height);
}

export async function embedJpgImage(
  context: PdfContext,
  input: Uint8Array | ArrayBuffer | string
): Promise<PdfImage> {
  const bytes = toBytes(input);
  const info = readJpegInfo(bytes);
  const stream = PdfStream.encoded(
    context.obj({
      Type: 'XObject',
      Subtype: 'Image',
      Width: info.width,
      Height: info.height,
      ColorSpace: info.colorSpace,
      BitsPerComponent: info.bitsPerComponent,
      Filter: 'DCTDecode',
      Decode: info.invertedCmyk ? [1, 0, 1, 0, 1, 0, 1, 0] : undefined,
    }),
    bytes
  );
  return new PdfImage(context.register(stream), info.width, info.height);
}
