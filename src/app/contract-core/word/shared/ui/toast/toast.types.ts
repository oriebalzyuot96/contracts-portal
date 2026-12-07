/** Look and urgency of a toast: a notice is announced politely, an error as an alert. */
export enum ToastTone {
  Info = 'info',
  Success = 'success',
  Error = 'error',
}
export type ToastToneRef = ToastTone | `${ToastTone}`;
