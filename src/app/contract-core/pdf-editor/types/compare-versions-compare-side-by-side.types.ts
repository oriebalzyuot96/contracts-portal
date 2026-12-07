import type { PlacedBox } from './compare-versions.types';
import type { VersionSide } from '../enums/compare-versions-version-side.enum';

/** One version's half of the side-by-side view. */
export interface ComparePane {
  readonly side: VersionSide;
  readonly titleKey: string;
  readonly isOpenDocument: boolean;
  /** Null when the change being shown has no place in this version. */
  readonly pageIndex: number | null;
  readonly aspectRatio: string;
  readonly boxes: readonly PlacedBox[];
}
