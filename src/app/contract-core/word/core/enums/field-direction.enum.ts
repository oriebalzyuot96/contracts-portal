/** Writing direction of an input: from its content, or fixed. */
export enum FieldDirection {
  Auto = 'auto',
  Ltr = 'ltr',
  Rtl = 'rtl',
}
export type FieldDirectionRef = FieldDirection | `${FieldDirection}`;
