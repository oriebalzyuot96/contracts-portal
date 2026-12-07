import type { TagClass } from '../enums/signatures-tag-class.enum';

export interface DerNode {
  readonly source: Uint8Array;
  readonly tagClass: TagClass;
  readonly constructed: boolean;
  readonly tagNumber: number;
  /** Offset of the identifier octet in `source`. */
  readonly offset: number;
  readonly headerLength: number;
  /** Content length (for an indefinite length, up to the end-of-contents marker). */
  readonly length: number;
  readonly indefinite: boolean;
  /** Children of a constructed element, in order. */
  readonly children: readonly DerNode[];
}

export interface DerOptions {
  maxDepth?: number;
  maxNodes?: number;
}
