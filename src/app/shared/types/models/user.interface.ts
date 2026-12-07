import { UserTypeEnum } from '../enums/user-type.enum';
import { NafathAuthMode } from '../enums/nafath-auth-mode';
import { IUserPagePermission } from './role-permission.interface';
import { PreferredMfaMethod } from '../enums/preferred-mfa-method.enum';

export interface IUser {
  UserId: string;
  UserEmail: string;
  FirstName: string;
  UserName: string;
  PhoneNumber: string;
  UserTypeId: UserTypeEnum;
  UserTypeCode: string;
  IsGregorian: boolean;
  CustomerId: number;
  BeneficiaryId: number;
  FirstLogin: boolean;
  Permission: string[];
  nbf: number;
  exp: number;
  iss: string;
  aud: string;
  avatar: string;
}

export interface IUserData {
  permissionsLoaded?: boolean;
  companyName: string;
  permissions: IUserPagePermission[];
  avatar: string | null;
  roleId: string;
  id: string;
  customerId: number;
  beneficiaryId: number;
  userTypeId: number | UserTypeEnum;
  userTypeName: string | null;
  firstName: string;
  userName: string;
  email: string;
  phoneNumber: string;
  createdOn: string;
  createdBy: string | null;
  modifiedOn: string | null;
  modifiedBy: string | null;
  isActive: boolean;
  isDeleted: boolean;
  isGregorian: boolean;
  isSirarSigning: boolean;
  isUsedMicroservice: boolean;
}

export interface IUserLogin {
  userName: string;
  password: string;
  recaptchaKey: string;
  otpKey: string;
  recaptchaToken?: string;
}

export interface IUserLoginResponse {
  token: string;
  refreshToken: string;
  refreshTokenExpiryTime: string | number | Date;
}

export interface IUserValidateLogin {
  userName: string;
  password: string;
  recaptchaToken: string;
  isCompany: boolean;
  recaptcha: string | Record<string, unknown>;
}

export interface IUserValidateLoginResponse {
  email: string;
  phoneNumber: string;
  userTypeId: UserTypeEnum | number;
  recaptchaKey: string;
  mfaToken: string;
  hasLinkedAuthenticatorApp?: boolean;
  preferredMfaMethod?: PreferredMfaMethod | null;
}

export interface IForgetPassword {
  userName: string;
  recaptchaToken?: string;
}

export interface IIndividualForgetPassword {
  userId: string;
}

export interface IForgetPasswordResponse {
  isRequestReset: boolean;
}

export interface IResetPassword {
  userName: string;
  newPassword: string;
  token: string;
  p: string; // Encrypted userId|token string
  recaptcha: string | Record<string, unknown>;
  recaptchaToken: string;
}

export interface IResetPassworddResponse {
  isReset: boolean;
}

export interface IBeginAuthenticatorLoginResponse {
  sessionKey: string;
  hasLinkedAuthenticator: boolean;
  email: string;
  maskedEmail: string;
}

export interface IVerifySetupEmailOtpResponse {
  qrCodeDataUri: string;
  setupKey: string;
  issuer?: string;
  account?: string;
}

export interface ISendAuthenticatorRecoveryOtpResponse {
  sent: boolean;
  maskedEmail: string;
  validForSeconds: number;
}

export interface IConfirmAuthenticatorSetupResponse {
  backupCode: string;
  /** Synthetic OTP key returned on change-authenticator sessions so Login can be called immediately. */
  otpKey?: string | null;
}

export interface IAuthenticateAuthenticatorCodeResponse {
  otpKey: string;
}

export interface INafathLogin {
  nationalId: number;
}

export interface INafathLoginResponse {
  transId: string;
  random: string;
  status: string | number;
  message: string | null;
  trace: string | number | null;
  nafathMode: NafathAuthMode;
}

export interface IIndividualSignUp {
  idNumber: number;
  name: string;
  phoneNumber: string;
  email: string;
  password: string;
  confirmPassword: string;
}
