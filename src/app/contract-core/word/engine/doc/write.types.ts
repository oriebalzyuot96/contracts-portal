import { Rels } from './parts';
import { PendingPictureKind } from './shapes.enum';
import { Fspa } from './shapes.types';

/** A picture whose drawing is put in place of `token` once its bytes are read. */
export type PendingPicture =
  | { kind: PendingPictureKind.Inline; token: string; location: number; rels: Rels }
  | { kind: PendingPictureKind.Floating; token: string; fspa: Fspa; pib: number; rels: Rels };
