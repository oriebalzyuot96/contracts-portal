import type { Leaf } from './accessibility-leaf.model';

export interface OpenItem {
  readonly body: Leaf;
  readonly edge: number;
  readonly size: number;
}
