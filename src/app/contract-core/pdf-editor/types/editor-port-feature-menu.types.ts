import type { FeaturePanel } from '../enums/editor-port-feature-panel.enum';

/** A PDF library panel the editor menu opens. */
export interface FeatureMenuItem {
  readonly panel: FeaturePanel;
  /** A Material icon name. */
  readonly icon: string;
  readonly labelKey: string;
  /** The panel changes the open document, so it is offered only where that is allowed. */
  readonly editsDocument: boolean;
  /** The panel works on the document's bookmarks, so it is offered only when there are some. */
  readonly needsBookmarks: boolean;
}

/** What decides which panels the editor menu offers. */
export interface FeatureMenuState {
  /** The document can be changed here (not viewing, signing or reviewing). */
  readonly canEdit: boolean;
  /** The screen turns the accessibility check on. */
  readonly accessibilityCheck: boolean;
  /** The open PDF has bookmarks. */
  readonly hasBookmarks: boolean;
  /** The screen detects fields and adds them through its own flow, so a file's form can be imported. */
  readonly formImport?: boolean;
}
