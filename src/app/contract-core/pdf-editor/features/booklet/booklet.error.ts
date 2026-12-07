import type { BookletBlockReason } from '../../enums/booklet-block-reason.enum';

/** The library would not make a booklet from the file, for the reason given. */
export class BookletRefusedError extends Error {
  readonly reason: BookletBlockReason;

  constructor(reason: BookletBlockReason) {
    super(`Booklet refused: ${reason}`);
    this.name = 'BookletRefusedError';
    this.reason = reason;
  }
}
