/**
 * Turns a projection profile into rule positions: every stretch of consecutive entries at or above
 * `minValue` is one rule (stretches closer than `mergeGap` are one), placed at its centre.
 */
export function rulePositions(profile: ArrayLike<number>, minValue: number, mergeGap: number): number[] {
  const stretches: [number, number][] = [];
  let start = -1;
  for (let i = 0; i <= profile.length; i++) {
    const on = i < profile.length && profile[i] >= minValue;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      const last = stretches[stretches.length - 1];
      if (last && start - last[1] <= mergeGap) last[1] = i - 1;
      else stretches.push([start, i - 1]);
      start = -1;
    }
  }
  return stretches.map(([from, to]) => (from + to) / 2);
}
