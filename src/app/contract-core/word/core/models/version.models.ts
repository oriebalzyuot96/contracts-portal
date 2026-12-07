/** A saved snapshot of a .docx, kept in this browser. */
export interface Version {
  id: number;
  file: string;
  time: number;
  author: string;
  note: string;
  size: number;
}

export interface StoredVersion extends Version {
  data: Blob;
}
