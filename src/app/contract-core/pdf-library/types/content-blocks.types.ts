import type { Rect } from '../page';
import type { TextLine } from './content-text.types';

export interface LineBox {
  readonly line: TextLine;
  readonly box: Rect;
  readonly size: number;
  readonly rtl: number;
  readonly chars: number;
}

export interface Gap {
  readonly start: number;
  readonly end: number;
}
