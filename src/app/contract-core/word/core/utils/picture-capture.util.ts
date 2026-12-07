const PNG = 'image/png';

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('empty canvas'))), PNG)
  );
}

/** Colours every painted shape of an icon file except white ones, so one icon follows the chosen theme. */
export function recolourSvg(svg: string, hex: string): string {
  return svg.replace(/\b(fill|stroke)="#(?!f{3}"|f{6}")[0-9a-f]{3,8}"/gi, `$1="#${hex}"`);
}

/**
 * Draws an SVG file's text as a PNG of `size` pixels square. Word shows SVG pictures only with a
 * raster fallback beside them, so the icon goes in as the PNG itself, drawn large enough to print.
 */
export async function svgToPng(svg: string, size: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('icon failed to load'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    const scale = Math.min(size / (img.naturalWidth || size), size / (img.naturalHeight || size));
    const w = (img.naturalWidth || size) * scale;
    const h = (img.naturalHeight || size) * scale;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    return await canvasBlob(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** First frame of a GIF or other raster as PNG so .docx and PDF exports always embed a picture. */
export async function rasterToPng(blob: Blob): Promise<Blob | null> {
  try {
    if (typeof createImageBitmap !== 'function') return null;
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx || !canvas.width || !canvas.height) {
      bitmap.close();
      return null;
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const out = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(b => resolve(b), PNG)
    );
    return out?.size ? out : null;
  } catch {
    return null;
  }
}

export type ScreenCapture = { blob: Blob; width: number; height: number } | 'unsupported' | 'cancelled';

/**
 * Asks the browser for a screen, window or tab to share and returns one frame of it as a PNG.
 * The browser shows its own chooser; sharing stops as soon as the frame is taken.
 */
export async function captureScreen(): Promise<ScreenCapture> {
  const media = navigator.mediaDevices;
  if (!media?.getDisplayMedia) return 'unsupported';
  let stream: MediaStream;
  try {
    stream = await media.getDisplayMedia({ video: true, audio: false });
  } catch {
    return 'cancelled';
  }
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx || !canvas.width || !canvas.height) return 'cancelled';
    ctx.drawImage(video, 0, 0);
    return { blob: await canvasBlob(canvas), width: canvas.width, height: canvas.height };
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}
