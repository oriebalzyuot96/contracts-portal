import type { FontClassName } from '../types/content-font-class-name.types';

export interface FontLook {
  /** The font's name without style words ("Times New Roman"), as far as it can be told. */
  readonly family: string;
  readonly fontClass: FontClassName;
  readonly bold: boolean;
  readonly italic: boolean;
}
