import type { InkKind } from '../types/tools-ink-kind.types';

export interface InkMark {
  readonly kind: InkKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
