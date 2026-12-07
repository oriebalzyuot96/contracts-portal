export { protectPdf, protectDocument, unprotectPdf, inspectProtection } from './protect';
export type {
  ProtectOptions,
  UnprotectOptions,
  ProtectionInfo,
  PasswordPrepOptions,
} from '../types/protect.types';
export { ProtectionAlgorithm } from '../enums/protection-algorithm.enum';
export { PdfPermission } from '../enums/protect-pdf-permission.enum';
export { PasswordRole } from '../enums/protect-password-role.enum';
export { ProtectErrorCode } from '../enums/protect-error-code.enum';
export { PdfProtectError } from './errors';
export { PROTECT_LIMITS } from '../constants/protect.constants';
export { permissionBits, permissionsFromBits } from './permissions';
export { ALL_PERMISSIONS } from '../constants/protect-2.constants';
export { saslprep } from './saslprep';
export { hardenedHash } from './modern-keys';
