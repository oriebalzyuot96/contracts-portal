import { detectFileKind } from 'src/app/shared/utils/upload-check.util';

/** The longest side a converted picture is drawn at, in pixels. */
const MAX_SIDE = 2000;
/** The size given to an SVG that declares none. */
const FALLBACK_SIDE = 1024;
const CONVERTIBLE = new Set(['webp', 'svg', 'gif', 'bmp']);

/** Whether the bytes are a picture the PDF cannot hold as is but the browser can draw. */
export function isConvertibleImage(bytes: Uint8Array): boolean {
  const kind = detectFileKind(bytes.subarray(0, 1024));
  return !!kind && CONVERTIBLE.has(kind);
}

async function loadImage(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Draws a WebP, SVG, GIF or BMP picture onto a canvas and returns it as PNG bytes, so it can be
 * embedded in the PDF. An SVG is drawn as an image, which runs none of its scripts. Null when the
 * browser cannot draw it.
 */
export async function rasterizeToPng(bytes: Uint8Array): Promise<Uint8Array | null> {
  const svg = detectFileKind(bytes.subarray(0, 1024)) === 'svg';
  try {
    const image = await loadImage(
      new Blob([bytes as BlobPart], { type: svg ? 'image/svg+xml' : '' })
    );
    const naturalWidth = image.naturalWidth || FALLBACK_SIDE;
    const naturalHeight = image.naturalHeight || FALLBACK_SIDE;
    const scale = Math.min(1, MAX_SIDE / Math.max(naturalWidth, naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
    return png ? new Uint8Array(await png.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
