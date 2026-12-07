import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { HyphenationValues } from '../../../core/models/layout-tools.models';
import { LayoutToolsService } from '../../../core/services/layout-tools/layout-tools.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

/** Word's Hyphenation Options: automatic hyphenation, words in capitals, the zone and the limit of consecutive hyphens. */
@Component({
  selector: 'dc-wce-hyphenation-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, TextField, TranslatePipe],
  templateUrl: './hyphenation-dialog.component.html',
  styleUrl: './hyphenation-dialog.component.scss',
})
export class HyphenationDialog {
  readonly closed = output<void>();
  private readonly layout = inject(LayoutToolsService);
  protected readonly values = signal<HyphenationValues>(this.layout.hyphenation());

  protected set<K extends keyof HyphenationValues>(key: K, value: HyphenationValues[K]): void {
    this.values.update((v) => ({ ...v, [key]: value }));
  }

  protected setNumber(key: 'zoneCm' | 'limit', text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (Number.isFinite(n) && n >= 0) this.set(key, n);
  }

  protected manual(): void {
    this.closed.emit();
    this.layout.manualHyphenation();
  }

  protected apply(): void {
    this.layout.applyHyphenation(this.values());
    this.closed.emit();
  }
}
