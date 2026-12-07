import type { RunLine } from './text-edit-run-line.model';

export interface RunLayout {
  readonly lines: readonly RunLine[];
  readonly height: number;
}
