import type { FitType } from '../enums/interactive-fit-type.enum';

/** An explicit destination: a page and how to show it. */
export interface PageDestination {
  pageIndex: number;
  fit: FitType;
  /** The numbers after the fit type (left/top/zoom for XYZ, ...); null where the view is left unchanged. */
  args: (number | null)[];
}

/** A page with an optional view. */
export interface PageDestinationInput {
  pageIndex: number;
  fit?: FitType;
  left?: number | null;
  top?: number | null;
  zoom?: number | null;
  args?: (number | null)[];
}

export interface NamedDestinationInput {
  name: string;
}

/** A destination as written: a page with an optional view, or the name of a named destination. */
export type DestinationInput = PageDestinationInput | NamedDestinationInput;

export interface UnresolvedDestination {
  name: string;
  unresolved: true;
}

/** A resolved destination, or the name it refers to when that name is not defined. */
export type ResolvedDestination = PageDestination | UnresolvedDestination;
