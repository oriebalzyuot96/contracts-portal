/** A clause of the open document: a heading with the text under it. */
export interface LibraryClause {
  pid: number;
  title: string;
  preview: string;
  words: number;
  locked: boolean;
}
