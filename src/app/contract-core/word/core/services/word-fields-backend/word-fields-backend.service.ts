import { inject, Injectable } from '@angular/core';
import { FeedbackService } from '../feedback/feedback.service';
import type { WordFieldsPayload } from './models/word-fields-backend.model';

/**
 * The server side of a Word template's fields: saving the field-to-recipient links on the template,
 * and sending the fields into the signing flow. Neither endpoint exists yet, so both actions show a
 * coming-soon notice; wiring them is this one class.
 */
@Injectable()
export class WordFieldsBackendService {
  private readonly feedback = inject(FeedbackService);
  readonly isAvailable = false;

  saveToTemplate(payload: WordFieldsPayload): Promise<boolean> {
    return this.unavailable(payload);
  }

  useForSigning(payload: WordFieldsPayload): Promise<boolean> {
    return this.unavailable(payload);
  }

  private unavailable(_payload: WordFieldsPayload): Promise<boolean> {
    this.feedback.info('WORD_EDITOR_FIELDS_SERVER_SOON');
    return Promise.resolve(false);
  }
}
