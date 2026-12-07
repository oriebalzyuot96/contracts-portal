import type { TextStyle } from './text-edit-text-style.model';

/** A piece of a laid-out line in one look. */
export interface RunSegment {
  readonly text: string;
  readonly style: TextStyle;
  readonly width: number;
}
