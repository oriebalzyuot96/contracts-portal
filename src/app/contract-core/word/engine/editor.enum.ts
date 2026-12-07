export enum StackMove {
  Forward = 'forward',
  Backward = 'backward',
  Front = 'front',
  Back = 'back',
}

/** Things a user deletes (or resolves) that the app offers to undo from its notice. */
export enum RemovedKind {
  Field = 'field',
  Comment = 'comment',
  Reply = 'reply',
  Object = 'object',
  Page = 'page',
  Accepted = 'accepted',
  Rejected = 'rejected',
}
