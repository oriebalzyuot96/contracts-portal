import type { GridSelection } from '../models/page-grid-grid-selection.model';

export const EMPTY_SELECTION: GridSelection = { selected: new Set(), anchor: null, focus: 0 };
