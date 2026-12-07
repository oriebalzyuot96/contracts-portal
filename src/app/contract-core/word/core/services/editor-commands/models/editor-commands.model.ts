import type { WrapKind } from '../../../../engine/objects';

/** How the Insert Picture dialog wants a picture placed; every part is optional. */
export interface PicturePlacement {
  name?: string;
  /** Size on the page in pixels. */
  size?: { w: number; h: number };
  alt?: string;
  wrap?: WrapKind;
  /** Where a floating picture goes, in page pixels. */
  at?: { x: number; y: number } | null;
}
