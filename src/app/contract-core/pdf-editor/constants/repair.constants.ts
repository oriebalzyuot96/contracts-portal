import { RepairFailure } from '../enums/repair-failure.enum';
import { RepairKind } from '../enums/repair-kind.enum';

export const REPAIR_MESSAGE_KEYS: Readonly<Record<RepairKind, string>> = {
  [RepairKind.RebuiltIndex]: 'PDF_EDITOR_REPAIR_REBUILT_INDEX',
  [RepairKind.MissingHeader]: 'PDF_EDITOR_REPAIR_MISSING_HEADER',
  [RepairKind.JunkBeforeHeader]: 'PDF_EDITOR_REPAIR_JUNK_BEFORE_HEADER',
  [RepairKind.MisplacedObjects]: 'PDF_EDITOR_REPAIR_MISPLACED_OBJECTS',
  [RepairKind.StreamLengths]: 'PDF_EDITOR_REPAIR_STREAM_LENGTHS',
  [RepairKind.Truncated]: 'PDF_EDITOR_REPAIR_TRUNCATED',
  [RepairKind.Other]: 'PDF_EDITOR_REPAIR_OTHER',
};

export const REPAIR_FAILURE_KEYS: Readonly<Record<RepairFailure, string>> = {
  [RepairFailure.NotPdf]: 'PDF_EDITOR_REPAIR_FAILED_NOT_PDF',
  [RepairFailure.Damaged]: 'PDF_EDITOR_REPAIR_FAILED_DAMAGED',
  [RepairFailure.Unsafe]: 'PDF_EDITOR_REPAIR_FAILED_UNSAFE',
  [RepairFailure.Protected]: 'PDF_EDITOR_REPAIR_FAILED_PROTECTED',
};
