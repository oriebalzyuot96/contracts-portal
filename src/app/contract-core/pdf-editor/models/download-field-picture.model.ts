export interface FieldPicture {
  bytes: Uint8Array;
  /** PNG and JPEG embed as they are; any other picture is drawn by the browser into a PNG first. */
  kind: 'png' | 'jpeg' | 'other';
}
