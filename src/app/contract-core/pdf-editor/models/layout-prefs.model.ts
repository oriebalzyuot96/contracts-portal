import type { GridStepMm } from '../types/layout-grid-step-mm.types';
import type { CanvasBackground } from '../types/layout-canvas-background.types';

/** The layout choices remembered between visits, in this browser only. */
export interface LayoutPrefs {
  readonly rulers: boolean;
  readonly grid: boolean;
  readonly gridStepMm: GridStepMm;
  readonly snapToGrid: boolean;
  /** Corner grip or round handles on every side. */
  readonly resizeHandles?: 'corner' | 'circles';
  /** What is behind the pages. */
  readonly background?: CanvasBackground;
  /** How round the corners of fields are, in pixels. */
  readonly fieldRadius?: number;
}
