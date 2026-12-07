import { Block } from './model';
import { PartType, NoteKind } from './document.types.enum';

export { PartType, NoteKind };

export interface Note {
  kind: NoteKind;
  id: string;
  blocks: Block[];
}

/** A header or footer part, edited as its own story. */
export interface StoryPart {
  id: string;
  kind: 'header' | 'footer';
  path: string;
  root: Document;
  blocks: Block[];
  dirty: boolean;
  isNew: boolean;
}

/** The footnotes or endnotes part of the package. */
export interface NotePart {
  path: string;
  root: Document;
  isNew: boolean;
  dirty: boolean;
}
