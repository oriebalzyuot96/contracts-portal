import type { RunSegment } from './text-edit-run-segment.model';

export interface RunLine {
  readonly segments: readonly RunSegment[];
  readonly text: string;
  readonly width: number;
  readonly last: boolean;
  readonly top: number;
  /** The line's height: its largest size times the line spacing. */
  readonly height: number;
  /** The largest size on the line, in points. */
  readonly size: number;
}
