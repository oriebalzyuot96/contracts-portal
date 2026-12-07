import { EditorMode } from '../enums/editor-mode.enum';

/** The document a host app is asked about. */
export interface DocumentRef {
  /** The file name as opened. */
  name: string;
}

/**
 * Who the person is and what they may do, supplied by the host app (usually from its API).
 * The default local provider keeps today's behaviour: the person picked in the top bar, no
 * groups, every mode. Replace it by providing `ROLE_PROVIDER`.
 */
export interface RoleProvider {
  /** Name matched against w:ed of editable ranges and written as the author of changes. */
  currentUser(): string;
  /** Groups matched against w:edGrp of editable ranges (editors, owners, contributors, administrators). */
  groups(): readonly string[];
  /** Modes the person may use on this document, in the order they are offered; the first opens. */
  allowedModes(doc: DocumentRef): Promise<readonly EditorMode[]>;
}
