import type { BlockOp } from '../../../../engine/collab';
import type { PresencePoint, ServerUser } from '../models/collaboration.model';

/** Opens a document in place of the current one; the editor shell provides it. */
export type CollabReload = (data: Uint8Array) => Promise<void>;

/**
 * Someone's caret and selection, relayed by the server to everyone else in the room with `from` set
 * to the sender. Null ends mean the caret is somewhere the others cannot see, such as a header.
 */
export interface CursorMessage {
  type: 'cursor';
  from: string;
  name: string;
  anchor: PresencePoint | null;
  focus: PresencePoint | null;
}

export type ServerMessage =
  | {
      type: 'welcome';
      you: string;
      users: ServerUser[];
      locks: Record<string, string>;
      snapshot: string | null;
      patches: { from: string; ops: BlockOp[] }[];
    }
  | { type: 'presence'; users: ServerUser[] }
  | { type: 'locks'; locks: Record<string, string> }
  | { type: 'patch'; from: string; ops: BlockOp[] }
  | { type: 'snapshot'; from: string; docx: string }
  | { type: 'reject'; key?: string; locks: Record<string, string> }
  | CursorMessage
  | { type: 'needSnapshot' }
  | { type: 'snapshotAck' };

export type CollabEngine = typeof import('../../../../engine/collab');
