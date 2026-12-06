import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { ContractDocument } from '../../../core/data/data.types';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { DialogComponent } from '../../../shared/ui/dialog/dialog.component';
import { DialogSize } from '../../../shared/ui/dialog/dialog.enums';
import { IconComponent } from '../../../shared/ui/icon/icon.component';

/** A paper-like preview of a document page. The real portal opens its PDF and Word editors here. */
@Component({
  selector: 'app-document-preview',
  imports: [DialogComponent, IconComponent, TranslatePipe],
  templateUrl: './document-preview.component.html',
  styleUrl: './document-preview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentPreviewComponent {
  readonly document = input<ContractDocument | null>(null);
  readonly contractName = input('');
  readonly closed = output<void>();

  protected readonly size = DialogSize.Large;
  protected readonly page = signal(1);
  protected readonly pages = computed(() => this.document()?.pages ?? 1);
  protected readonly lines = computed(() => {
    const seed = this.page() * 7 + (this.document()?.name.length ?? 0);
    return Array.from({ length: 16 }, (_, i) => 55 + ((seed * (i + 3)) % 45));
  });

  protected go(delta: number): void {
    this.page.update(p => Math.min(this.pages(), Math.max(1, p + delta)));
  }

  protected close(): void {
    this.page.set(1);
    this.closed.emit();
  }
}
