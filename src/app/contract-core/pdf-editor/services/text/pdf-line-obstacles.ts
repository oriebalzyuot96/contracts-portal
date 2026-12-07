import type { PageTextLine } from '../../models/text-edit-page-text-line.model';
import type { TextBox } from '../../models/text-edit-text-box.model';
import type { OverflowObstacle } from '../../types/text-overflow-obstacle.types';

export const LINE_OBSTACLE_PREFIX = 'line:';

function overlaps(a: TextBox['rect'], b: TextBox['rect']): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function lineObstacleId(page: number, index: number): string {
  return `${LINE_OBSTACLE_PREFIX}${page}:${index}`;
}

/** Index of the page line an obstacle id stands for, or null for an id of a box. */
export function lineIndexOf(id: string, page: number): number | null {
  const prefix = `${LINE_OBSTACLE_PREFIX}${page}:`;
  if (!id.startsWith(prefix)) return null;
  const index = Number(id.slice(prefix.length));
  return Number.isInteger(index) ? index : null;
}

/** The page's lines no box covers yet: text that stays where it is unless it is pushed. */
export function lineObstacles(
  page: number,
  lines: readonly PageTextLine[],
  boxes: readonly TextBox[]
): OverflowObstacle[] {
  const covers = boxes.filter(box => box.page === page && box.cover).map(box => box.cover!);
  const obstacles: OverflowObstacle[] = [];
  lines.forEach((line, index) => {
    if (covers.some(cover => overlaps(cover, line))) return;
    obstacles.push({
      id: lineObstacleId(page, index),
      page,
      rect: { x: line.x, y: line.y, width: line.width, height: line.height },
      kind: 'text',
    });
  });
  return obstacles;
}
