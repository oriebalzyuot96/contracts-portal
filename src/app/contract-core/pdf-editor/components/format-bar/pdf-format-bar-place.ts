import type { PlaceRect } from '../../models/format-bar-place-rect.model';
import type { FormatBarPlace } from '../../models/format-bar-place.model';
/**
 * Places the format bar above the selected box, inside `bounds` (both in the same coordinates):
 * under it when the docked ribbon or the top edge leaves no room, aligned to the box's start
 * edge, and always fully on screen.
 */
export function placeFormatBar(
  box: PlaceRect,
  bar: { width: number; height: number },
  bounds: { width: number; height: number },
  options: { topInset?: number; gap?: number; margin?: number; rtl?: boolean } = {}
): FormatBarPlace {
  const { topInset = 0, gap = 8, margin = 8, rtl = false } = options;
  const minTop = topInset + margin;
  const maxTop = Math.max(minTop, bounds.height - bar.height - margin);
  const above = box.top - bar.height - gap;
  const under = box.top + box.height + gap;
  let top: number;
  let below = false;
  if (above >= minTop) {
    top = Math.min(above, maxTop);
  } else {
    below = true;
    top = Math.min(Math.max(under, minTop), maxTop);
  }
  const start = rtl ? box.left + box.width - bar.width : box.left;
  const maxLeft = bounds.width - bar.width - margin;
  const left = maxLeft < margin ? margin : Math.min(Math.max(start, margin), maxLeft);
  return { top: Math.round(top), left: Math.round(left), below };
}
