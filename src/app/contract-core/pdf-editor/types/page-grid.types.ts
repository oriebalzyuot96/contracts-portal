import type { PageGridAction } from '../enums/page-grid-action.enum';
import type { PageGridGesture } from '../enums/page-grid-gesture.enum';
import type { GridSelection } from '../models/page-grid-grid-selection.model';

export interface PageGridActionButton {
  readonly action: PageGridAction;
  readonly icon: string;
  /** A translation key. */
  readonly label: string;
  readonly disabled: boolean;
}

export interface PageGridGestureState {
  kind: PageGridGesture;
  readonly pointerId: number;
  /** Where the pointer went down, from the inline start of the grid, in grid px. */
  readonly start: { readonly x: number; readonly y: number };
  /** The pointer now, in viewport px. */
  client: { x: number; y: number };
  /** The page pressed, or null on the background. */
  readonly page: number | null;
  readonly touch: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  /** The choice when the gesture began, which a band adds to or replaces. */
  readonly base: GridSelection;
  readonly additive: boolean;
}
