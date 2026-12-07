import type { Block } from '../../../../engine/model';

/** Someone in the room, as the server describes them. */
export interface CollabUser {
  id: string;
  name: string;
  caret: string | null;
  /** Colour slot (1 to COLOR_SLOTS), the same on every screen because it comes from the id. */
  slot: number;
}

export interface ServerUser {
  id: string;
  name: string;
  caret: string | null;
}

export interface BlockIndex {
  body: Block[];
  changes: number;
  epoch: number;
  keys: (string | null)[];
  /** Paragraph id to the index of the top-level block holding it. */
  at: Map<number, number>;
}

/** A position others can find: the paragraph's w14:paraId and an offset in it. */
export interface PresencePoint {
  p: string;
  off: number;
}
