export interface FocusStepContext {
  readonly rtl: boolean;
  readonly columns: number;
  /** Rows that fit on screen, for Page Up and Page Down. */
  readonly rowsPerScreen: number;
  readonly count: number;
}
