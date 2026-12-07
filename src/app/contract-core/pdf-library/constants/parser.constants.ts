/** 1 whitespace, 2 delimiter, 0 regular. */
export const CHAR_CLASS = (() => {
  const table = new Uint8Array(256);
  for (const c of [0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]) table[c] = 1;
  for (const c of '()<>[]{}/%') table[c.charCodeAt(0)] = 2;
  return table;
})();
