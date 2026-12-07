/** Look of a button. Plain is unstyled: the caller styles it through the --wce-btn-* seams. */
export enum ButtonVariant {
  Primary = 'primary',
  Ghost = 'ghost',
  Danger = 'danger',
  Plain = 'plain',
  Link = 'link',
}
export type ButtonVariantRef = ButtonVariant | `${ButtonVariant}`;

export enum ButtonSize {
  Md = 'md',
  Sm = 'sm',
}
export type ButtonSizeRef = ButtonSize | `${ButtonSize}`;

/** The native type of a button. */
export enum ButtonType {
  Button = 'button',
  Submit = 'submit',
}
export type ButtonTypeRef = ButtonType | `${ButtonType}`;
