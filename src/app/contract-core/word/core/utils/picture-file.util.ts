/** Reading a picture the page shows: its bytes for saving, and its own size for Original size. */

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'image/tiff': 'tif',
};

/** The file extension of a picture type; png for one it does not know. */
export const pictureExtension = (type: string): string => EXTENSIONS[type] ?? 'png';

/** The picture behind a blob: or data: URL of the page; refuses any other address. */
export async function pictureBlob(src: string): Promise<Blob> {
  if (!/^(blob:|data:image\/)/.test(src)) throw new Error('The picture cannot be read');
  return (await fetch(src)).blob();
}

/** The picture's own size in pixels, as the browser decodes it. */
export function pictureSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('The picture cannot be read'));
    img.src = src;
  });
}
