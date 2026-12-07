import { PreviewKind } from '../../../enums/preview-kind.enum';
import type { VariableError } from '../../../../engine/variables';

/** A value the preview could not use: the variable, its value and why. */
export interface PreviewProblem {
  key: string;
  value: string;
  error: VariableError | 'missing';
}

export interface PreviewState {
  kind: PreviewKind;
  problems: PreviewProblem[];
  hidden: number;
}
