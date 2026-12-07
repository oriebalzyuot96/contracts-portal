/** Raised to the caller of a job that was cancelled. */
export class BackgroundJobCancelledError extends Error {
  constructor() {
    super('The background job was cancelled');
    this.name = 'BackgroundJobCancelledError';
  }
}
