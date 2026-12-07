import type { PageRect } from './page-objects.types';
import type { LinkTargetKind } from '../enums/link-edit-link-target-kind.enum';

/** Where a link goes: an address, or a page (0-based) of the same document. */
export interface LinkTarget {
  readonly kind: LinkTargetKind;
  readonly url?: string;
  readonly page?: number;
}

/** A link area of a page, from the file. */
export interface PageLink {
  readonly id: string;
  readonly page: number;
  /** Its place in the page's /Annots, and its object number when it has one, to tell it apart. */
  readonly index: number;
  readonly objectNumber: number | null;
  /** Its area on the page as shown. */
  readonly rect: PageRect;
  readonly target: LinkTarget;
}

/** A change to one link; what is left out stays as it was. */
export interface LinkEdit {
  readonly page: number;
  readonly index: number;
  readonly objectNumber: number | null;
  readonly remove?: boolean;
  readonly rect?: PageRect;
  readonly target?: LinkTarget;
}
