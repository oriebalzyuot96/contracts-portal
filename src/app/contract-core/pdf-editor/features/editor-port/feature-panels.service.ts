import { Injectable, signal } from '@angular/core';
import type { FeaturePanel } from '../../enums/editor-port-feature-panel.enum';

/** Which PDF library panel is open in one editor; one at a time. */
@Injectable()
export class FeaturePanelsService {
  readonly open = signal<FeaturePanel | null>(null);

  toggle(panel: FeaturePanel): void {
    this.open.update(current => (current === panel ? null : panel));
  }

  /** Opens a panel, closing any other; a panel already open stays open. */
  show(panel: FeaturePanel): void {
    this.open.set(panel);
  }

  close(): void {
    this.open.set(null);
  }
}
