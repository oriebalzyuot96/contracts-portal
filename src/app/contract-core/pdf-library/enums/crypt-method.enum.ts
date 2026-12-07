/** How strings or streams of an encrypted file are enciphered. */
export enum CryptMethod {
  None = 'none',
  Rc4 = 'rc4',
  Aes128 = 'aes128',
  Aes256 = 'aes256',
}
