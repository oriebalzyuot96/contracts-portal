import { ResizeDir } from '../enums/resize-dir.enum';
import type { GridStepMm } from '../types/layout-grid-step-mm.types';
import type { RulerGuides } from '../models/layout-ruler-guides.model';
import type { CanvasBackground } from '../types/layout-canvas-background.types';
import type { LayoutPrefs } from '../models/layout-prefs.model';

/** Grid sizes offered, in millimetres, measured like the rulers from the page's top-left corner. */
export const GRID_STEPS_MM = [5, 10, 20] as const;

export const DEFAULT_GRID_STEP_MM: GridStepMm = 10;

export const NO_GUIDES: RulerGuides = { x: [], y: [] };

export const CANVAS_BACKGROUNDS: readonly CanvasBackground[] = [
  'white',
  'grey',
  'tint',
  'dots',
  'lines',
];

/** The corner roundness offered for fields, in pixels; small (3) by default. */
export const FIELD_RADII: readonly number[] = [0, 2, 3, 4, 8, 12];

export const DEFAULT_LAYOUT_PREFS: LayoutPrefs = {
  rulers: false,
  grid: false,
  gridStepMm: DEFAULT_GRID_STEP_MM,
  snapToGrid: true,
  resizeHandles: 'circles',
  background: 'grey',
  fieldRadius: 3,
};

/** Which handle of a field is dragged when resizing from its sides and corners. */
export const RESIZE_DIRS: readonly ResizeDir[] = [
  ResizeDir.Nw,
  ResizeDir.N,
  ResizeDir.Ne,
  ResizeDir.E,
  ResizeDir.Se,
  ResizeDir.S,
  ResizeDir.Sw,
  ResizeDir.W,
];
