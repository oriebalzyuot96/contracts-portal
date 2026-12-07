/** A bookmark of the document: its title, the page it opens (0-based, null when unknown), and children. */
export interface OutlineEntry {
  readonly title: string;
  readonly page: number | null;
  readonly children: readonly OutlineEntry[];
}
