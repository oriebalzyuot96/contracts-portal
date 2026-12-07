/** A steady colour per author name, for tracked changes and comment avatars. Kept tiny so the shell can use it. */
const PALETTE = ['#b3261e', '#1a5fb4', '#8a4b00', '#6a1b9a', '#00696b'];
export function authorColor(author: string): string {
  let h = 0;
  for (const c of author) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
