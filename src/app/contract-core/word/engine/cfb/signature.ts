/** The eight bytes every compound file ([MS-CFB]) starts with. */
export const CFB_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

/** Whether the data is a compound file: a Word 97-2003 document or an encrypted Office file. */
export function isCompoundFile(data: Uint8Array): boolean {
  return data.length >= 512 && CFB_SIGNATURE.every((b, i) => data[i] === b);
}
