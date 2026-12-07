import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LanguageCodeEnum } from '../../../../../../shared/types/enums/language-code.enum';
import { rectOf } from '../../../../pdf-geometry';
import { PdfEditorContext } from '../../../../services/context/pdf-context.service';
import { PdfFieldStore } from '../../../../services/field-store/pdf-field-store.service';
import { fieldKey } from '../../../../shared/helper/field-key';
import { PdfTabOrder } from '../../tab-order.service';

/** The Tab number of each field of one page, at the corner a reader meets first. */
@Component({
  selector: 'dc-pdf-tab-order-badges',
  templateUrl: './tab-order-badges.component.html',
  styleUrl: './tab-order-badges.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfTabOrderBadgesComponent {
  readonly page = input.required<number>();
  readonly zoom = input.required<number>();

  private readonly store = inject(PdfFieldStore);
  private readonly context = inject(PdfEditorContext);
  private readonly tabOrder = inject(PdfTabOrder);

  protected readonly badges = computed(() => {
    const numbers = this.tabOrder.numbers();
    const selected = this.store.selectedIds();
    const rtl = this.context.lang() === LanguageCodeEnum.Arabic;
    return (this.store.byPage().get(this.page()) ?? []).map(field => {
      const rect = rectOf(field);
      const key = fieldKey(field);
      return {
        key,
        number: numbers.get(key) ?? 0,
        x: rtl ? rect.x + rect.width : rect.x,
        y: rect.y,
        selected: selected.has(key),
      };
    });
  });
}
