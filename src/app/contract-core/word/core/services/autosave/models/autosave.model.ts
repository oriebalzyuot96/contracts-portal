/** One kept copy of a document in this browser. */
export interface Draft {
  id: number;
  doc: string;
  time: number;
  size: number;
  data: Blob;
}
