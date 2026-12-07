/** Where checking the signatures of the open document stands. */
export enum SignaturesCheckState {
  Idle = 'idle',
  Checking = 'checking',
  Ready = 'ready',
  Failed = 'failed',
}
