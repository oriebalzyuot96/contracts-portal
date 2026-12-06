import {
  ContractStatus,
  ContractType,
  DocumentKind,
  HistoryAction,
  OwnerCategory,
  Permission,
  RecipientKind,
  RecipientRole,
  RecipientState,
  ReminderMethod,
  SigningOrder,
  SignMethod,
  UserStatus,
} from './data.enums';

export interface Recipient {
  id: string;
  kind: RecipientKind;
  name: string;
  idNumber: string;
  email: string;
  mobile: string;
  role: RecipientRole;
  state: RecipientState;
  actedAt?: string;
  note?: string;
}

export interface ContractDocument {
  id: string;
  name: string;
  kind: DocumentKind;
  pages: number;
  sizeKb: number;
}

export interface HistoryEntry {
  id: string;
  at: string;
  actor: string;
  action: HistoryAction;
  note?: string;
}

export interface ExpiryReminder {
  enabled: boolean;
  method: ReminderMethod;
  daysBefore: number;
  repeatEveryDays: number;
}

export interface ApprovalReminder {
  enabled: boolean;
  method: ReminderMethod;
  afterHours: number;
}

export interface PromissoryNote {
  enabled: boolean;
  amount: number;
  dueDate: string;
}

export interface Contract {
  id: string;
  reference: string;
  fileName: string;
  type: ContractType;
  category: OwnerCategory;
  creatorId: string;
  departmentId: string;
  createdAt: string;
  updatedAt: string;
  startDate: string;
  expiryDate: string;
  status: ContractStatus;
  notes: string;
  signMethod: SignMethod;
  signingOrder: SigningOrder;
  recipients: Recipient[];
  documents: ContractDocument[];
  expiryReminder: ExpiryReminder;
  approvalReminder: ApprovalReminder;
  promissoryNote: PromissoryNote;
  history: HistoryEntry[];
  reason?: string;
}

export type ContractDraft = Omit<Contract, 'id' | 'reference' | 'createdAt' | 'updatedAt' | 'history' | 'status'>;

export interface User {
  id: string;
  name: string;
  email: string;
  mobile: string;
  roleId: string;
  departmentId: string;
  status: UserStatus;
  createdAt: string;
  lastActiveAt?: string;
}

export type UserDraft = Pick<User, 'name' | 'email' | 'mobile' | 'roleId' | 'departmentId'>;

export interface Role {
  id: string;
  name: string;
  nameAr: string;
  description: string;
  descriptionAr: string;
  permissions: Permission[];
}

export interface Department {
  id: string;
  code: string;
  name: string;
  active: boolean;
}

export type DepartmentDraft = Pick<Department, 'code' | 'name'>;

export interface PortalData {
  contracts: Contract[];
  users: User[];
  roles: Role[];
  departments: Department[];
}
