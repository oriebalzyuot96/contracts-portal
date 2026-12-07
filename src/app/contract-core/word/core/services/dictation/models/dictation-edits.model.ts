import type { Editor } from '../../../../engine/editor';
import type { Pos } from '../../../../engine/model';

/** The text the last finished phrase put in the document, which "delete that" and "bold that" act on. */
export interface DictatedPhrase {
  editor: Editor;
  /** Where the phrase's own text starts, after the space put in front of it. */
  from: Pos;
  /** Where it starts with that space, which "delete that" removes too. */
  cut: Pos;
  to: Pos;
  /** The editor's change count right after the phrase went in: undo removes exactly it while nothing else changed. */
  typed: number;
  /** The change count after the phrase or a command on it; the range is stale once anything else changes. */
  stamp: number;
}
