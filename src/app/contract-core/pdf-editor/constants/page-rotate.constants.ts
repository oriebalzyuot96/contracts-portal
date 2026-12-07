import { RotateDirection } from '../enums/rotate-direction.enum';
import type { RotateEdit } from '../types/page-rotate-rotate-edit.types';

export const ROTATE_DEGREES: Readonly<Record<RotateDirection, RotateEdit['degrees']>> = {
  [RotateDirection.Left]: -90,
  [RotateDirection.Right]: 90,
  [RotateDirection.Half]: 180,
};
