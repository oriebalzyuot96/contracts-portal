import { computed, inject, Injectable, signal } from '@angular/core';
import type { FeaturePanel } from '../../../enums/editor-port-feature-panel.enum';
import { FeaturePanelsService } from '../../editor-port/feature-panels.service';
import { PDF_FEATURE_HOST } from '../../editor-port/pdf-feature-host.token';
import { estimateSeconds, needsHugeConfirmation } from '../huge-file-guard.util';

/** Asks before a page-wide panel opens on a huge document; one answer covers that panel's visit. */
@Injectable()
export class HugeFileGuardService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly panels = inject(FeaturePanelsService);
  private readonly confirmed = signal<FeaturePanel | null>(null);

  readonly pageCount = computed(() => this.host.pagesCount());
  readonly seconds = computed(() => estimateSeconds(this.pageCount()));
  /** The open panel is a page-wide one on a huge document and has not been confirmed. */
  readonly pending = computed(() => {
    const open = this.panels.open();
    return open !== this.confirmed() && needsHugeConfirmation(open, this.pageCount());
  });

  confirm(): void {
    this.confirmed.set(this.panels.open());
  }

  cancel(): void {
    this.panels.close();
  }

  /** Forgets the answer once the panel is closed, so the next visit asks again. */
  forget(): void {
    if (this.panels.open() === null) this.confirmed.set(null);
  }
}
