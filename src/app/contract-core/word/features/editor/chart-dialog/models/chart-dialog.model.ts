/** What a value cell shows under its input: the result of its formula, or the error that stopped it. */
export interface CellResult {
  text: string;
  error: boolean;
  formula: boolean;
}
