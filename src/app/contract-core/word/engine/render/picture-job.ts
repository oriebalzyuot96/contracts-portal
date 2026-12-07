/** Messages exchanged with the picture worker. */
export interface PictureJob {
  id: number;
  bytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

export interface PictureResult {
  id: number;
  blob: Blob | null;
}
