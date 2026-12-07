import type { ResizeDir } from '../pdf-layout';

export type PdfFieldControl =
  | 'resize'
  | 'delete'
  | 'settings'
  | 'gear'
  | 'rotate'
  | 'move'
  | `resize-${ResizeDir}`;
