export interface PageDifference {
  /** 0-based page in the open document (or where the page would be). */
  readonly page: number;
  readonly added: readonly string[];
  readonly removed: readonly string[];
}
