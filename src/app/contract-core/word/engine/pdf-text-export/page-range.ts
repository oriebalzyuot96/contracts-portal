/**
 * The 1-based pages a range text names, such as "1-3, 5, 8-": sorted, without repeats, kept to the
 * document. An empty text is every page. Null when the text is not a range or names no page.
 */
export function parsePageRange(text: string, total: number): number[] | null {
  const t = text.trim();
  if (!t) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>();
  for (const part of t.split(/[,;\u060c]/)) {
    const m = /^\s*(\d*)\s*(-?)\s*(\d*)\s*$/.exec(part);
    if (!m || (!m[1] && !m[3])) return null;
    const from = m[1] ? +m[1] : 1;
    const to = m[2] ? (m[3] ? +m[3] : total) : from;
    if (from < 1 || to < from) return null;
    for (let p = from; p <= Math.min(to, total); p++) pages.add(p);
  }
  return pages.size ? [...pages].sort((a, b) => a - b) : null;
}
