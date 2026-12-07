import type { RgbColor } from '../graphics';
import type { DestinationInput, ResolvedDestination } from './interactive-destinations.types';

export interface OutlineItem {
  title: string;
  destination?: ResolvedDestination;
  /** The URI of a /URI action. */
  url?: string;
  /** True when the URI is not http, https, mailto or tel (javascript:, file:, ...). */
  unsafeUrl?: boolean;
  /** The action type when the item runs an action other than GoTo or URI (Named, Launch, ...). */
  action?: string;
  color?: RgbColor;
  bold: boolean;
  italic: boolean;
  /** Whether the item shows its children (a positive /Count). */
  open: boolean;
  children: OutlineItem[];
}

export interface OutlineReadResult {
  items: OutlineItem[];
  /** True when a cycle, the depth ceiling or the item ceiling cut the walk short. */
  truncated: boolean;
}

export interface OutlineInput {
  title: string;
  /** Where the item goes: a page (with an optional view) or a named destination. */
  destination?: DestinationInput;
  /** A link to open instead of a destination. */
  url?: string;
  color?: RgbColor;
  bold?: boolean;
  italic?: boolean;
  /** Show the children when the document opens. Default false. */
  open?: boolean;
  children?: OutlineInput[];
}
