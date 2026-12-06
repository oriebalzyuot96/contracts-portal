export enum ContractStatus {
  Draft = 'draft',
  Pending = 'pending',
  PartiallySigned = 'partially-signed',
  Active = 'active',
  Rejected = 'rejected',
  Cancelled = 'cancelled',
  NoResponse = 'no-response',
  Expired = 'expired',
  Closed = 'closed',
}

export enum ContractType {
  Lease = 'lease',
  Supply = 'supply',
  Employment = 'employment',
  Services = 'services',
  Nda = 'nda',
  Sales = 'sales',
}

export enum OwnerCategory {
  Single = 'single',
  Multi = 'multi',
}

export enum RecipientKind {
  Individual = 'individual',
  Entity = 'entity',
}

export enum RecipientRole {
  Signer = 'signer',
  Approver = 'approver',
  Copy = 'copy',
}

export enum RecipientState {
  Waiting = 'waiting',
  Current = 'current',
  Done = 'done',
  Rejected = 'rejected',
}

export enum SignMethod {
  Nafath = 'nafath',
  Otp = 'otp',
}

export enum ReminderMethod {
  Email = 'email',
  Sms = 'sms',
  InApp = 'in-app',
}

export enum SigningOrder {
  Sequential = 'sequential',
  Parallel = 'parallel',
}

export enum DocumentKind {
  Main = 'main',
  Attachment = 'attachment',
}

export enum HistoryAction {
  Created = 'created',
  Edited = 'edited',
  Sent = 'sent',
  Viewed = 'viewed',
  Approved = 'approved',
  Signed = 'signed',
  Rejected = 'rejected',
  Cancelled = 'cancelled',
  Reminded = 'reminded',
  CopySent = 'copy-sent',
  LinkResent = 'link-resent',
  Closed = 'closed',
  Resubmitted = 'resubmitted',
}

export enum UserStatus {
  Active = 'active',
  Inactive = 'inactive',
  Invited = 'invited',
}

export enum NotifyChannel {
  Email = 'email',
  Sms = 'sms',
}

export enum Permission {
  CreateContracts = 'create-contracts',
  ApproveContracts = 'approve-contracts',
  SignContracts = 'sign-contracts',
  ManageUsers = 'manage-users',
  ManageTemplates = 'manage-templates',
  ViewReports = 'view-reports',
  ManageSettings = 'manage-settings',
}

export enum Tone {
  Success = 'success',
  Warning = 'warning',
  Caution = 'caution',
  Danger = 'danger',
  Neutral = 'neutral',
  Info = 'info',
  Brand = 'brand',
}
