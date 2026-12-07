import {
  ContractType,
  OwnerCategory,
  RecipientKind,
  RecipientRole,
  SigningOrder,
  SignMethod,
} from '../../../core/data/data.enums';
import { ApprovalReminder, ContractDocument, ExpiryReminder } from '../../../core/data/data.types';
import { TranslationKey } from '../../../core/i18n/en';

export enum FormStep {
  Basics = 'basics',
  Documents = 'documents',
  Recipients = 'recipients',
  Fields = 'fields',
  Settings = 'settings',
  Review = 'review',
}

export const FORM_STEPS: readonly FormStep[] = [
  FormStep.Basics,
  FormStep.Documents,
  FormStep.Recipients,
  FormStep.Fields,
  FormStep.Settings,
  FormStep.Review,
];

export interface RecipientForm {
  id: string;
  kind: RecipientKind;
  role: RecipientRole;
  name: string;
  idNumber: string;
  email: string;
  mobile: string;
}

export interface ContractFormModel {
  fileName: string;
  type: ContractType | null;
  category: OwnerCategory;
  departmentId: string | null;
  startDate: string;
  expiryDate: string;
  notes: string;
  documents: ContractDocument[];
  recipients: RecipientForm[];
  signingOrder: SigningOrder;
  signMethod: SignMethod;
  expiryReminder: ExpiryReminder;
  approvalReminder: ApprovalReminder;
  promissoryEnabled: boolean;
  promissoryAmount: string;
  promissoryDueDate: string;
}

export type FieldErrors = Partial<Record<string, TranslationKey>>;
