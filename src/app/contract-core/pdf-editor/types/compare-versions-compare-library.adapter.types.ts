import type { Matrix } from '@contract-core/pdf-library/types/graphics.types';
import type { VersionPageSize } from './compare-versions.types';

/** How one page is shown: the matrix from its own coordinates to the shown page, and its size. */
export interface PageView {
  readonly matrix: Matrix;
  readonly size: VersionPageSize;
}
