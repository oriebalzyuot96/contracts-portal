/** How the contract header's save status reads: view only, unsaved changes, or saved. */
export enum ContractStatusTone {
  View = 'view',
  Dirty = 'dirty',
  Clean = 'clean',
}
