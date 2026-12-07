import type { Rect } from '../page';

export interface Rule {
  box: Rect;
  range: [number, number];
}
