import { inject, Injectable, signal } from '@angular/core';
import { SignatureBreakAnswer } from '../../../../enums/editor-port-signature-break-answer.enum';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { breaksSignatures } from '../../../editor-port/save-error.util';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';

/** Writes a change to the document the same way for every kind of numbering. */
@Injectable()
export class NumberingCommitService {
  private readonly host = inject(PDF_FEATURE_HOST);

  readonly status = signal<TaskStatus>(TaskStatus.Idle);
  readonly result = signal<NumberingResult | null>(null);
  /** Asking for a second click: without version history the change cannot be taken back. */
  readonly confirming = signal(false);

  get working(): boolean {
    return this.status() === TaskStatus.Working;
  }

  /** Forgets the last answer, as when the settings change. */
  reset(): void {
    this.confirming.set(false);
    this.result.set(null);
    if (!this.working) this.status.set(TaskStatus.Idle);
  }

  /**
   * Builds the changed file from the open one and puts it in the editor, which keeps the old file
   * as a version. A signed file asks first; declining leaves everything as it was.
   */
  async run(
    build: (bytes: Uint8Array, allowBreakingSignatures: boolean) => Promise<Uint8Array>,
    noticeKey: string
  ): Promise<NumberingResult> {
    if (this.working) return NumberingResult.Declined;
    if (!this.host.keepsHistory() && !this.confirming()) {
      this.confirming.set(true);
      return this.finish(NumberingResult.Confirming);
    }
    this.confirming.set(false);
    const answer = await this.host.confirmSignatureBreak();
    if (answer === SignatureBreakAnswer.Cancelled) return this.finish(NumberingResult.Declined);
    this.status.set(TaskStatus.Working);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const changed = await build(bytes, answer === SignatureBreakAnswer.Agreed);
      if (!(await this.host.replaceDocument(changed, noticeKey))) throw new Error('Refused');
      return this.finish(NumberingResult.Done);
    } catch (error) {
      return this.finish(
        breaksSignatures(error) ? NumberingResult.SignaturesKept : NumberingResult.Failed
      );
    }
  }

  private finish(result: NumberingResult): NumberingResult {
    this.result.set(result);
    this.status.set(
      result === NumberingResult.Done
        ? TaskStatus.Done
        : result === NumberingResult.Failed || result === NumberingResult.SignaturesKept
          ? TaskStatus.Failed
          : TaskStatus.Idle
    );
    return result;
  }
}
