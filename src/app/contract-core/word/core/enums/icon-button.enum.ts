/** Size of an icon button. */
export enum IconButtonSize {
  Md = 'md',
  Sm = 'sm',
}
export type IconButtonSizeRef = IconButtonSize | `${IconButtonSize}`;

/** Colour of an icon button: neutral, destructive or confirming. */
export enum IconButtonTone {
  Default = 'default',
  Danger = 'danger',
  Ok = 'ok',
}
export type IconButtonToneRef = IconButtonTone | `${IconButtonTone}`;
