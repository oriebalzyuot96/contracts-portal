import { inject, Injectable } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library';
import { PdfRepairService } from '../repair/pdf-repair.service';
import { PdfSignaturesService } from '../signatures/pdf-signatures.service';
import type { IntakeResult } from '../../types/safety-shared-document-intake.types';
import { IntakeStatus } from '../../enums/safety-shared-intake-status.enum';

/**
 * The one call the editor makes with a file's bytes before showing it: refuse what cannot be
 * opened (a file that needs a password is never unlocked here), report what the loader repaired,
 * and start checking its signatures. A file that is encrypted but opens with the empty password
 * (only its permissions are restricted) opens like any other.
 */
@Injectable()
export class PdfDocumentIntakeService {
  private readonly repair = inject(PdfRepairService);
  private readonly signatures = inject(PdfSignaturesService);

  async open(bytes: Uint8Array): Promise<IntakeResult> {
    this.repair.reset();
    this.signatures.reset();
    try {
      const document = await PdfDocument.load(bytes, { updateMetadata: false });
      document.getPageCount();
      this.repair.describe(document, bytes);
      void this.signatures.inspect(document);
      return { status: IntakeStatus.Ready, bytes };
    } catch (error) {
      this.repair.fail(error);
      return { status: IntakeStatus.Unreadable, bytes: null };
    }
  }

  /** Re-reads a document the editor rewrote (a page edit, a redaction): repairs and signatures. */
  async refresh(bytes: Uint8Array): Promise<void> {
    await this.repair.inspect(bytes);
    await this.signatures.inspect(bytes);
  }

  /** The editor is closing: nothing about the file is kept. */
  close(): void {
    this.repair.reset();
    this.signatures.reset();
  }
}
