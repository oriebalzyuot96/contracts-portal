/** The last searches with hits, newest first, without repeats; at most `limit`. */
export function rememberSearch(recent: readonly string[], query: string, limit = 6): string[] {
  const q = query.trim();
  if (!q) return [...recent];
  return [q, ...recent.filter(r => r !== q)].slice(0, limit);
}
