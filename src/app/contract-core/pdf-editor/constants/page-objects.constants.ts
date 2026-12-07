import { FrameHandle } from '../enums/page-objects-frame-handle.enum';

/** The smallest a frame can be made, in points. */
export const MIN_FRAME_POINTS = 4;

/** The handles shown on a frame being changed, corners first. */
export const FRAME_HANDLES: readonly FrameHandle[] = [
  FrameHandle.TopStart,
  FrameHandle.TopEnd,
  FrameHandle.BottomStart,
  FrameHandle.BottomEnd,
  FrameHandle.Top,
  FrameHandle.Bottom,
  FrameHandle.Start,
  FrameHandle.End,
];
