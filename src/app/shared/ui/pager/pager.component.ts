import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { IconComponent } from '../icon/icon.component';
import { SelectComponent } from '../select/select.component';
import { SelectOption } from '../select/select.types';

@Component({
  selector: 'app-pager',
  imports: [IconComponent, SelectComponent, TranslatePipe],
  templateUrl: './pager.component.html',
  styleUrl: './pager.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PagerComponent {
  readonly total = input.required<number>();
  readonly page = model(1);
  readonly pageSize = model(10);

  private readonly i18n = inject(I18nService);
  protected readonly sizes: readonly SelectOption<number>[] = [10, 25, 50].map(n => ({ value: n, label: String(n) }));
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  protected readonly from = computed(() => (this.total() ? (this.page() - 1) * this.pageSize() + 1 : 0));
  protected readonly to = computed(() => Math.min(this.total(), this.page() * this.pageSize()));
  protected readonly summary = computed(() =>
    this.i18n.t('pager.summary', { from: this.from(), to: this.to(), total: this.total() }),
  );

  protected setSize(size: number | null): void {
    if (size === null) return;
    this.pageSize.set(size);
    this.page.set(1);
  }

  protected go(page: number): void {
    this.page.set(Math.min(Math.max(1, page), this.pages()));
  }
}
