/** What the editor shell lends the engine's view events: its thumbnail rail, shortcuts and resize. */
export interface ViewEventsHost {
  /** The thumbnail rail, when it is shown. */
  rail(): HTMLElement | null;
  renderThumbs(): void;
  shortcut(e: KeyboardEvent): boolean;
  onResize(): void;
}
