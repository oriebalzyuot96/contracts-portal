import { computed, Injectable, signal } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library';
import { RepairOutcome } from '../../enums/repair-outcome.enum';
import { hasEndMarker, repairReportOf, unrepairableReport } from './repair-classifier';
import type { RepairedDocument, RepairReport } from '../../types/repair.types';

/**
 * What the loader had to repair in the open PDF, for the notice beside the pages. A repaired file
 * still opens; a file that cannot be repaired gets a plain explanation instead of a blank editor.
 */
@Injectable()
export class PdfRepairService {
  private readonly current = signal<RepairReport | null>(null);
  private readonly dismissed = signal(false);

  readonly report = this.current.asReadonly();
  /** The report to show: repairs or a failure, until the person dismisses it. */
  readonly notice = computed<RepairReport | null>(() => {
    const report = this.current();
    return report && report.outcome !== RepairOutcome.Intact && !this.dismissed() ? report : null;
  });

  /** Opens `bytes` only to learn what is damaged; never throws. */
  async inspect(bytes: Uint8Array): Promise<RepairReport> {
    try {
      const document = await PdfDocument.load(bytes, {
        ignoreEncryption: true,
        updateMetadata: false,
      });
      document.getPageCount();
      return this.describe(document, bytes);
    } catch (error) {
      return this.fail(error);
    }
  }

  /** Reports on a document that is already open, so the file is not parsed a second time. */
  describe(document: RepairedDocument, bytes: Uint8Array): RepairReport {
    return this.show(
      repairReportOf({
        messages: document.repairs,
        headerOffset: document.loadReport?.headerOffset ?? 0,
        hasEndMarker: hasEndMarker(bytes),
      })
    );
  }

  /** Records that the file could not be opened at all. */
  fail(error: unknown): RepairReport {
    return this.show(unrepairableReport(error));
  }

  dismiss(): void {
    this.dismissed.set(true);
  }

  /** Forgets the last file's report (a new file is opening). */
  reset(): void {
    this.current.set(null);
    this.dismissed.set(false);
  }

  private show(report: RepairReport): RepairReport {
    this.current.set(report);
    this.dismissed.set(false);
    return report;
  }
}
