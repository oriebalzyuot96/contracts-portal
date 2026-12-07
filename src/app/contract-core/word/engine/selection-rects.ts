/** A box on a page, in client pixels. */
export interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Most a gap between two boxes of one line may be and still count as touching. */
const TOUCH_PX = 0.75;

/** Joins boxes of the same line that touch, so a line of many runs is one selection box, not one per run. */
export function joinTouching(boxes: RectBox[]): RectBox[] {
  if (boxes.length < 2) return boxes;
  const sorted = [...boxes].sort((a, b) => a.top - b.top || a.left - b.left);
  const out: RectBox[] = [];
  for (const box of sorted) {
    const last = out[out.length - 1];
    if (
      last &&
      Math.abs(last.top - box.top) < TOUCH_PX &&
      Math.abs(last.height - box.height) < TOUCH_PX &&
      box.left <= last.left + last.width + TOUCH_PX
    ) {
      last.width = Math.max(last.left + last.width, box.left + box.width) - last.left;
    } else out.push({ ...box });
  }
  return out;
}
