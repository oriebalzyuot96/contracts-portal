/** How the page tiles sit in the scrolling area. All numbers are CSS px; x counts from the inline start. */
export interface GridMetrics {
  /** Width of a tile. */
  readonly tileWidth: number;
  /** Height of a tile, label included. */
  readonly tileHeight: number;
  readonly gap: number;
  readonly padding: number;
}
