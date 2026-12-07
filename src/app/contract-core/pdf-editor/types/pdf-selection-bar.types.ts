import type { AlignMode } from '../pdf-arrange';

export interface AlignButton {
  readonly mode: AlignMode;
  readonly icon: string;
  readonly label: string;
}
