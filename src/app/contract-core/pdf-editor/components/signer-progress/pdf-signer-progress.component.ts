import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

/** Signing: required-field progress and a control to pulse-outline every field on the PDF. */
@Component({
  selector: 'dc-pdf-signer-progress',
  imports: [TranslateModule],
  templateUrl: './pdf-signer-progress.component.html',
  styleUrl: './pdf-signer-progress.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfSignerProgressComponent {
  readonly done = input.required<number>();
  readonly total = input.required<number>();
  readonly highlighting = input(false);
  readonly highlightingEmpty = input(false);
  readonly highlight = output<void>();
  readonly highlightEmpty = output<void>();

  protected readonly remaining = computed(() => Math.max(0, this.total() - this.done()));
  protected readonly complete = computed(() => this.total() > 0 && this.remaining() === 0);
  protected readonly percent = computed(() =>
    this.total() > 0 ? Math.min(100, Math.round((this.done() / this.total()) * 100)) : 0
  );

  protected onHighlightEmptyClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.highlightEmpty.emit();
  }

  protected onHighlightClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.highlight.emit();
  }
}