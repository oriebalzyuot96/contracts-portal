import { RotateDirection } from '../enums/rotate-direction.enum';
import { RotateScope } from '../enums/rotate-scope.enum';

/** What the Rotate dialog was asked to do, on a document of `count` pages showing `current`. */
export interface RotateChoice {
  readonly direction: RotateDirection;
  readonly scope: RotateScope;
  /** The typed page range (1-based), used for {@link RotateScope.Pages}. */
  readonly range: string;
  readonly current: number;
  readonly count: number;
}
