/** Where the search for blank pages stands. */
export enum BlankScanStatus {
  Idle = 'idle',
  Scanning = 'scanning',
  Ready = 'ready',
  Failed = 'failed',
  Removing = 'removing',
}
