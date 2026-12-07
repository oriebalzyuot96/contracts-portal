/** Messages exchanged with the zip worker that deflates a package off the main thread. */
export interface ZipPart {
  name: string;
  data: ArrayBuffer;
}

export interface ZipJob {
  id: number;
  files: ZipPart[];
  mimeType: string;
}

export interface ZipResult {
  id: number;
  blob: Blob | null;
}
