/** What the editor shell lends its keyboard shortcuts: the word count dialog and whether Ctrl+S saves. */
export interface ShortcutHost {
  countOpen(): boolean;
  closeCount(): void;
  stopFieldPainter(): void;
  /** Ctrl+S saves only where this editor saves (not embedded, with its header shown). */
  canSave(): boolean;
  /** Where the editor is embedded the host saves: tells it Ctrl+S was pressed. True when the key was taken. */
  requestSave?(): boolean;
  /** F6 and Shift+F6: moves the keyboard between the page, the toolbar and the side tabs. */
  cycleRegion(back: boolean): boolean;
}
