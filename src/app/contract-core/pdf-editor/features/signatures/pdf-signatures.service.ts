import { computed, Injectable, signal } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library';
import { verifyPdfSignatures } from '@contract-core/pdf-library/signatures/verify';
import { SaveDecision } from '../../enums/signatures-save-decision.enum';
import { SignatureVerdict } from '../../enums/signatures-signature-verdict.enum';
import { SignaturesBannerTone } from '../../enums/signatures-banner-tone.enum';
import { SignaturesCheckState } from '../../enums/signatures-check-state.enum';
import { bannerOf, signaturePagesOf, signatureViewOf } from './signature-view.adapter';
import type {
  SaveGuardOptions,
  SaveGuardRequest,
  SignatureReportSource,
  SignaturesBanner,
  SignatureView,
} from '../../types/signatures.types';

const NO_BANNER: SignaturesBanner = { tone: SignaturesBannerTone.None, messageKey: '' };

/**
 * The digital signatures of the open PDF: integrity of each one and what changed after it, checked
 * in the browser. Whether a signer's certificate is trusted is not decided here. Also asks before
 * a save that would rewrite a signed file.
 */
@Injectable()
export class PdfSignaturesService {
  private readonly stateSignal = signal(SignaturesCheckState.Idle);
  private readonly list = signal<readonly SignatureView[]>([]);
  private readonly panel = signal(false);
  private readonly bannerDismissed = signal(false);
  private readonly guard = signal<SaveGuardRequest | null>(null);
  private incremental = false;
  private run = 0;
  private decide: ((decision: SaveDecision) => void) | null = null;

  readonly state = this.stateSignal.asReadonly();
  readonly signatures = this.list.asReadonly();
  readonly panelOpen = this.panel.asReadonly();
  /** The save question being asked; null while none is. */
  readonly saveGuard = this.guard.asReadonly();
  /** Signature fields that hold a signature. */
  readonly signed = computed(() =>
    this.list().filter(signature => signature.verdict !== SignatureVerdict.Unsigned)
  );
  readonly banner = computed<SignaturesBanner>(() => bannerOf(this.signed()));
  /** The banner to show over the pages, until dismissed. */
  readonly visibleBanner = computed<SignaturesBanner>(() =>
    this.bannerDismissed() ? NO_BANNER : this.banner()
  );

  /** Checks the signatures of a file, or of a document already opened (needed when it is encrypted). */
  async inspect(source: Uint8Array | PdfDocument): Promise<void> {
    const run = ++this.run;
    this.stateSignal.set(SignaturesCheckState.Checking);
    this.list.set([]);
    this.bannerDismissed.set(false);
    try {
      const document =
        source instanceof PdfDocument
          ? source
          : await PdfDocument.load(source, { updateMetadata: false });
      const report = await verifyPdfSignatures(document);
      if (run !== this.run) return;
      const pages = report.signatures.length
        ? signaturePagesOf(document)
        : new Map<string, number[]>();
      this.present(report.signatures, pages, document.canSaveIncrementally);
    } catch {
      if (run !== this.run) return;
      this.incremental = false;
      this.stateSignal.set(SignaturesCheckState.Failed);
    }
  }

  /** Shows a verification report that was computed elsewhere (in a worker, for instance). */
  present(
    reports: readonly SignatureReportSource[],
    pages: ReadonlyMap<string, readonly number[]> = new Map(),
    canSaveIncrementally = false
  ): void {
    this.run++;
    this.incremental = canSaveIncrementally;
    this.bannerDismissed.set(false);
    this.list.set(
      reports.map(report => signatureViewOf(report, pages.get(report.fieldName) ?? []))
    );
    this.stateSignal.set(SignaturesCheckState.Ready);
  }

  /** Forgets the last document (another one is opening). */
  reset(): void {
    this.run++;
    this.decide?.(SaveDecision.Cancel);
    this.list.set([]);
    this.stateSignal.set(SignaturesCheckState.Idle);
    this.panel.set(false);
    this.bannerDismissed.set(false);
    this.incremental = false;
  }

  openPanel(): void {
    this.panel.set(true);
  }

  closePanel(): void {
    this.panel.set(false);
  }

  dismissBanner(): void {
    this.bannerDismissed.set(true);
  }

  /**
   * Call before a save that rewrites the whole file. Resolves at once when nothing is signed;
   * otherwise asks, offering the incremental save when the file and the change allow it.
   */
  confirmSave(options: SaveGuardOptions): Promise<SaveDecision> {
    const signatureCount = this.signed().length;
    if (!signatureCount) return Promise.resolve(SaveDecision.Proceed);
    this.decide?.(SaveDecision.Cancel);
    return new Promise<SaveDecision>(resolve => {
      this.decide = decision => {
        this.decide = null;
        this.guard.set(null);
        resolve(decision);
      };
      this.guard.set({
        incrementalOffered: options.incrementalPossible && this.incremental,
        signatureCount,
      });
    });
  }

  /** Asks before a change that replaces the whole file; true when it may go ahead. */
  async confirmRewrite(): Promise<boolean> {
    return (await this.confirmSave({ incrementalPossible: false })) !== SaveDecision.Cancel;
  }

  /** The save dialog's answer. */
  answerSave(decision: SaveDecision): void {
    if (decision === SaveDecision.Incremental && !this.guard()?.incrementalOffered) return;
    this.decide?.(decision);
  }
}
