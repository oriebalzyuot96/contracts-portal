/** Where a pointer gesture in the grid stands: pressed and not yet moved, dragging pages, or drawing a band. */
export enum PageGridGesture {
  PressTile = 'pressTile',
  PressBackground = 'pressBackground',
  Drag = 'drag',
  Band = 'band',
}
