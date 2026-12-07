import { Block, Inline, Wrap } from './model';
import { Status } from './compare.types.enum';

export { Status };

/** Pictures of both documents: comparison keys, and the current document's copy of an old picture. */
export interface CompareMedia {
  oldKey(relId: string): string;
  curKey(relId: string): string;
  /** The picture in the current document to show for an old one; null when it cannot be shown. */
  adopt(relId: string): { relId: string; src: string | null } | null;
}

export interface Piece {
  inl: Inline;
  start: number;
  end: number;
}

export interface Token {
  key: string;
  pieces: Piece[];
}

/** An open tracked insertion, joined while the wrapper around the inlines stays the same. */
export interface InsRun {
  parent: Wrap | null;
  wrap: Wrap;
}

export interface Item {
  status: Status;
  block: Block;
}

/** [kind, old index, current index]; the index not used by the kind is -1. */
export type Op = [number, number, number];
