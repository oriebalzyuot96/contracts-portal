/** The page without its text: images, rules, shapes and backgrounds, to sit behind the text. */
export interface DocxBackground {
  readonly data: Uint8Array;
  readonly mime: 'image/png' | 'image/jpeg';
}
