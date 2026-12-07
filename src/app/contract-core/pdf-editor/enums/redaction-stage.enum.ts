/** Where the redaction flow stands, from the review list to the result. */
export enum RedactionStage {
  Idle = 'idle',
  Review = 'review',
  Confirm = 'confirm',
  Applying = 'applying',
  Done = 'done',
  Failed = 'failed',
}
