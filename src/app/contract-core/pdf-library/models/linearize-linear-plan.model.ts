export interface LinearPlan {
  catalog: number;
  /** The first-page section: the first page's page object, then what it uses. */
  firstPage: number[];
  /** Pages after the first, each its page object then the objects only it uses. */
  pages: number[][];
  /** Objects used by more than one page and not by the first. */
  shared: number[];
  /** Objects no page uses. */
  other: number[];
  /** Every object each page uses, in the order met (page object first). */
  uses: number[][];
  /** Objects used by more than one page. */
  sharedUse: ReadonlySet<number>;
}
