import { afterNextRender, DestroyRef, ElementRef, inject } from '@angular/core';
import { DialogFocus } from './dialog-focus';
import { FeaturePanelsService } from './feature-panels.service';

/**
 * What every PDF library dialog does the same way: focus moves to its heading (the element marked
 * `data-dialog-title`) when it opens and back to the opener when it closes, Tab stays inside, and
 * Escape closes it. A panel component exists only while its dialog is open.
 */
export abstract class FeatureDialog {
  protected readonly panels = inject(FeaturePanelsService);
  private readonly root = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly focus = new DialogFocus();

  constructor() {
    afterNextRender(() =>
      this.focus.enter(this.root.nativeElement.querySelector<HTMLElement>('[data-dialog-title]'))
    );
    inject(DestroyRef).onDestroy(() => this.focus.leave());
  }

  /** Puts focus back on the heading, after the content under it was rebuilt. */
  protected focusHeading(): void {
    this.root.nativeElement.querySelector<HTMLElement>('[data-dialog-title]')?.focus();
  }

  protected close(): void {
    this.panels.close();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    const dialog = this.root.nativeElement.querySelector<HTMLElement>('[role="dialog"]');
    if (dialog) this.focus.trap(event, dialog);
  }
}
