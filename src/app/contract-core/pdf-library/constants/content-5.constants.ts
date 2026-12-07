/** Character classes of PDF syntax. */
export const WS = 1;

export const DELIM = 2;

export const CLASS = (() => {
  const table = new Uint8Array(256);
  for (const c of [0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]) table[c] = WS;
  for (const c of '()<>[]{}/%') table[c.charCodeAt(0)] = DELIM;
  return table;
})();
