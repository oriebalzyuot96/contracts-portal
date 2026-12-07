/** Word's Grow Font / Shrink Font steps; kept in step with `stepSize` in engine/view.ts, which the engine's own shortcuts use. */
const SIZE_STEPS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];

export function stepSize(size: number, up: boolean): number {
  if (up) return SIZE_STEPS.find(s => s > size) ?? Math.min(1638, Math.floor(size / 10) * 10 + 10);
  if (size > 72) return Math.max(72, Math.ceil(size / 10) * 10 - 10);
  return [...SIZE_STEPS].reverse().find(s => s < size) ?? Math.max(1, Math.ceil(size) - 1);
}
