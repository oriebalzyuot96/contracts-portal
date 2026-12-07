/** Why a regular-expression query is not searched. */
export enum FindPatternError {
  /** Not a valid JavaScript regular expression. */
  Invalid = 'invalid',
  /**
   * A repetition inside a repetition, such as (a+)+ or (\w*\s?)*: on text that almost matches, the
   * browser's backtracking matcher can take exponential time and freeze the page.
   */
  TooSlow = 'tooSlow',
}
