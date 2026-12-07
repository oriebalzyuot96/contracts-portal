import type { ViewRect } from './form-builder.types';

/** A widget as the tab order sees it. */
export interface TabStop {
  /** Where the widget is on the displayed page. */
  readonly rect: ViewRect;
  readonly tabIndex?: number;
  /** Position in the caller's list, which breaks ties. */
  readonly sequence: number;
}
