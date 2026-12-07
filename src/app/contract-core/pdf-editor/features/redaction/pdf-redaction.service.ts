import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { RedactionCheck } from '../../enums/redaction-check.enum';
import { RedactionFailure } from '../../enums/redaction-failure.enum';
import { RedactionStage } from '../../enums/redaction-stage.enum';
import type { RedactionOutcome, RedactionResult, RedactionReviewItem } from '../../types/redaction.types';
import { PDF_REDACTION_HOST, PDF_REDACTION_ENGINE } from '../../constants/redaction.constants';

/**
 * The redaction flow: review the boxes drawn in the editor, confirm (it is permanent), remove
 * what is under them from the file itself, and prove it by reading the result back. Until the
 * confirmation nothing in the file changes, and boxes are removed through the editor's own undo.
 */
@Injectable()
export class PdfRedactionService {
  private readonly host = inject(PDF_REDACTION_HOST);
  private readonly engine = inject(PDF_REDACTION_ENGINE);
  private readonly stageSignal = signal(RedactionStage.Idle);
  private readonly previews = signal<ReadonlyMap<string, string>>(new Map());
  private readonly resultSignal = signal<RedactionResult | null>(null);
  private previewRun = 0;
  private readonly wholePicturesSignal = signal(0);

  readonly stage = this.stageSignal.asReadonly();
  readonly result = this.resultSignal.asReadonly();
  /** Partly covered pictures that will be removed whole because they cannot be cut. */
  readonly wholePictures = this.wholePicturesSignal.asReadonly();
  /** Boxes drawn and waiting to be applied. */
  readonly pending = computed(() => this.host.boxes().length);
  /** The review list: each box with the text it will remove (null while that is being read). */
  readonly items = computed<
    readonly (Omit<RedactionReviewItem, 'text'> & { readonly text: string | null })[]
  >(() => {
    const previews = this.previews();
    return this.host.boxes().map(box => ({ ...box, text: previews.get(box.id) ?? null }));
  });

  constructor() {
    effect(() => {
      const boxes = this.host.boxes();
      const stage = this.stageSignal();
      untracked(() => {
        if (stage !== RedactionStage.Review && stage !== RedactionStage.Confirm) return;
        if (!boxes.length) this.stageSignal.set(RedactionStage.Idle);
        else void this.refreshPreviews();
      });
    });
  }

  /**
   * Opens the review list. Returns whether there was anything to review, so the editor's Apply
   * can hand over to this flow instead of writing the boxes itself.
   */
  requestReview(): boolean {
    if (!this.host.boxes().length || this.stageSignal() === RedactionStage.Applying) return false;
    this.resultSignal.set(null);
    this.stageSignal.set(RedactionStage.Review);
    return true;
  }

  reveal(id: string): void {
    this.host.revealBox(id);
  }

  /** Takes a box off the list; the editor's undo brings it back. */
  remove(id: string): void {
    if (this.stageSignal() === RedactionStage.Applying) return;
    this.host.removeBox(id);
  }

  askConfirmation(): void {
    if (this.stageSignal() === RedactionStage.Review && this.host.boxes().length)
      this.stageSignal.set(RedactionStage.Confirm);
  }

  backToReview(): void {
    if (this.stageSignal() === RedactionStage.Confirm) this.stageSignal.set(RedactionStage.Review);
  }

  /** Closes the flow; the boxes stay in the editor, unapplied. */
  close(): void {
    if (this.stageSignal() === RedactionStage.Applying) return;
    this.stageSignal.set(RedactionStage.Idle);
    this.resultSignal.set(null);
  }

  /** Applies the confirmed redactions. The open document changes only when verification passes. */
  async apply(): Promise<RedactionResult | null> {
    if (this.stageSignal() !== RedactionStage.Confirm) return null;
    const boxes = this.host.boxes();
    this.stageSignal.set(RedactionStage.Applying);
    if (this.host.confirmRewrite && !(await this.host.confirmRewrite())) {
      this.stageSignal.set(RedactionStage.Review);
      return null;
    }
    const bytes = await this.host.documentBytes().catch(() => null);
    if (!bytes) return this.fail(RedactionFailure.NoDocument);
    let outcome: RedactionOutcome;
    try {
      outcome = await this.engine.apply(bytes, boxes);
    } catch {
      return this.fail(RedactionFailure.Unreadable);
    }
    if (outcome.checks.some(check => check.outcome === RedactionCheck.Leaked)) {
      return this.fail(RedactionFailure.NotVerified, outcome);
    }
    const replaced = await this.host.replaceDocument(outcome.bytes).catch(() => false);
    if (!replaced) return this.fail(RedactionFailure.NotSaved, outcome);
    const result: RedactionResult = {
      summary: outcome.summary,
      checks: outcome.checks,
      failure: null,
    };
    this.resultSignal.set(result);
    this.stageSignal.set(RedactionStage.Done);
    await this.host.finish(boxes.map(box => box.id));
    this.host.clearHistoryBeforeRedaction();
    return result;
  }

  private fail(failure: RedactionFailure, outcome?: RedactionOutcome): RedactionResult {
    const result: RedactionResult = {
      summary: outcome?.summary ?? null,
      checks: outcome?.checks ?? [],
      failure,
    };
    this.resultSignal.set(result);
    this.stageSignal.set(RedactionStage.Failed);
    return result;
  }

  private async refreshPreviews(): Promise<void> {
    const run = ++this.previewRun;
    const boxes = this.host.boxes();
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes || run !== this.previewRun) return;
      const items = await this.engine.preview(bytes, boxes);
      if (run === this.previewRun)
        this.previews.set(new Map(items.map(item => [item.id, item.text])));
      const whole = await this.engine.wholePictures?.(bytes, boxes).catch(() => 0);
      if (run === this.previewRun) this.wholePicturesSignal.set(whole ?? 0);
    } catch {
      if (run === this.previewRun) this.previews.set(new Map(boxes.map(box => [box.id, ''])));
    }
  }
}
