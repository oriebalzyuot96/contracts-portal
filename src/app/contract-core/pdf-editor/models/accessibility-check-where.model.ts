import { A11yFix } from '../enums/accessibility-check-a11y-fix.enum';

export interface Where {
  readonly page?: number | null;
  readonly target?: string | null;
  readonly count?: number;
  readonly blocked?: readonly A11yFix[];
}
