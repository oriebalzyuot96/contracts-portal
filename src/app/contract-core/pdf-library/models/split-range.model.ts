import type { OutlineItem } from '../types/interactive-outlines.types';

export interface Range {
  start: number;
  end: number;
  items: OutlineItem[];
}
