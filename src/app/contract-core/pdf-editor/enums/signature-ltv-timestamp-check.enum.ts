/** Whether a timestamp really covers the signature it is attached to. */
export enum TimestampCheck {
  Matches = 'matches',
  DoesNotMatch = 'doesNotMatch',
  NotChecked = 'notChecked',
}
