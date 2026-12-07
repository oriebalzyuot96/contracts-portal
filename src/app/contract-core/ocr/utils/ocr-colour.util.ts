/** A 0xRRGGBB number as "#rrggbb". */
export function colourHex(colour: number): string {
  return `#${(colour & 0xffffff).toString(16).padStart(6, '0')}`;
}
