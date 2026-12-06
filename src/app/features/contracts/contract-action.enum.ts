export enum ContractAction {
  View = 'view',
  Edit = 'edit',
  Approve = 'approve',
  Reject = 'reject',
  Remind = 'remind',
  ResendLink = 'resend-link',
  CopyLink = 'copy-link',
  SendCopy = 'send-copy',
  Duplicate = 'duplicate',
  Resubmit = 'resubmit',
  Close = 'close',
  Cancel = 'cancel',
  Delete = 'delete',
}

export enum ContractsTab {
  All = 'all',
  Drafts = 'drafts',
  Mine = 'mine',
}

export enum CreatedRange {
  Any = 'any',
  Week = '7',
  Month = '30',
  Quarter = '90',
}

export enum ContractSort {
  Newest = 'newest',
  Oldest = 'oldest',
  Name = 'name',
  Expiry = 'expiry',
}

export enum QuickFilter {
  None = 'none',
  Mine = 'mine',
  InProgress = 'in-progress',
  ExpiringSoon = 'expiring',
  Completed = 'completed',
}
