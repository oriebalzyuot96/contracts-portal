/** The value that most of the others agree with, within a bucket of the given size. Linear. */
export function mostCommonValue(values: readonly number[], bucket: number): number {
  const counts = new Map<number, number>();
  let best = values[0];
  let bestCount = 0;
  for (const value of values) {
    const key = Math.round(value / bucket);
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    if (next > bestCount) {
      best = value;
      bestCount = next;
    }
  }
  return best;
}
