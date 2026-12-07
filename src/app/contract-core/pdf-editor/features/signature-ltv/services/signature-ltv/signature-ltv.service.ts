import { inject, Injectable, signal } from '@angular/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { PDF_LTV_LIBRARY } from '../../ltv-library.adapter';
import type { SignatureLtvInfo } from '../../../../types/signature-ltv.types';

/**
 * What each signature of the open document carries for checking it in the long term: a timestamp
 * and embedded revocation data. Read from the file only; nothing is fetched or validated online.
 */
@Injectable()
export class SignatureLtvService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly library = inject(PDF_LTV_LIBRARY);

  private readonly statusState = signal(TaskStatus.Idle);
  private readonly infosState = signal<readonly SignatureLtvInfo[]>([]);
  private run = 0;

  readonly available = this.library !== null;
  readonly status = this.statusState.asReadonly();
  readonly infos = this.infosState.asReadonly();

  /** Reads the open document again; call it after the document changes. */
  async load(): Promise<void> {
    if (!this.library) return;
    const run = ++this.run;
    this.statusState.set(TaskStatus.Working);
    try {
      const bytes = await this.host.documentBytes();
      const infos = bytes ? await this.library.read(bytes) : [];
      if (run !== this.run) return;
      this.infosState.set(infos);
      this.statusState.set(TaskStatus.Done);
    } catch {
      if (run !== this.run) return;
      this.infosState.set([]);
      this.statusState.set(TaskStatus.Failed);
    }
  }

  /** The information of one signature field, by its name; null until it is loaded. */
  infoFor(fieldName: string): SignatureLtvInfo | null {
    return this.infosState().find(info => info.fieldName === fieldName) ?? null;
  }
}
