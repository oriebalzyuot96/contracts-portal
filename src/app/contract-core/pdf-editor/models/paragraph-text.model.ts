import { type TextRun } from './text-runs-text-run.model';

export interface ParagraphText {
  readonly text: string;
  readonly runs: readonly TextRun[];
}
