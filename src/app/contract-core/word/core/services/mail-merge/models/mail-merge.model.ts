import type { VariableError } from '../../../../engine/variables.enum';

export interface MergeProblem {
  key: string;
  error: VariableError;
}
