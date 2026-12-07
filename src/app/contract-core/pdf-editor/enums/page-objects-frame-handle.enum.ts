/** What a drag on a frame changes: the whole frame, or one side or corner. */
export enum FrameHandle {
  Move = 'move',
  Top = 'n',
  Bottom = 's',
  Start = 'w',
  End = 'e',
  TopStart = 'nw',
  TopEnd = 'ne',
  BottomStart = 'sw',
  BottomEnd = 'se',
}
