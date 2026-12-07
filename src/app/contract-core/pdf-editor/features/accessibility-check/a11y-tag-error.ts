import { A11yTagFailure } from '../../enums/accessibility-check-a11y-tag-failure.enum';

/** Tagging did not go through; the document was not changed. */
export class A11yTagError extends Error {
  readonly reason: A11yTagFailure;

  constructor(reason: A11yTagFailure) {
    super(`The document could not be tagged (${reason})`);
    this.name = 'A11yTagError';
    this.reason = reason;
  }
}
