/** A canvas as encoded picture bytes; null when the browser cannot encode it. */
export async function canvasBytes(
  canvas: HTMLCanvasElement,
  mime: string,
  quality?: number
): Promise<Uint8Array | null> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, quality));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

/** Frees a canvas's pixels at once instead of waiting for collection. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}
