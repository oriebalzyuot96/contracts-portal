import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { checkFields } from '../../pdf-field-health';
import { type FieldIssue } from '../../models/field-health-field-issue.model';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import {
  fieldKey,
  PdfFieldStore,
} from '../../services/field-store/pdf-field-store.service';
import { filterGroups, groupFields } from '../../pdf-fields-list';
import { FIELD_TYPE_ICON, FIELD_TYPE_LABEL } from '../../constants/fields-list.constants';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { PdfTabOrder } from '../../features/tab-order/tab-order.service';
import { PdfTabOrderBarComponent } from '../../features/tab-order/components/tab-order-bar/tab-order-bar.component';

/**
 * Every placed field beside the pages, grouped by recipient, in page order. Clicking one selects
 * it and scrolls it into view, so a long contract can be checked without paging through it.
 */
@Component({
  selector: 'dc-pdf-fields-list',
  imports: [TranslateModule, MatIconModule, PdfTabOrderBarComponent],
  templateUrl: './pdf-fields-list.component.html',
  styleUrl: './pdf-fields-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfFieldsListComponent {
  protected readonly context = inject(PdfEditorContext);
  private readonly store = inject(PdfFieldStore);
  private readonly translate = inject(TranslateService);
  private readonly engine = inject(PdfEngine);
  protected readonly tabOrder = inject(PdfTabOrder);

  protected readonly query = signal('');
  protected readonly requiredOnly = signal(false);
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());

  protected readonly groups = computed(() =>
    groupFields(
      this.store.fields(),
      this.context.recipients(),
      field => this.context.recipientOf(field)?.key
    )
  );
  protected readonly shown = computed(() =>
    filterGroups(this.groups(), {
      query: this.query(),
      requiredOnly: this.requiredOnly(),
      labelOf: field => this.translate.instant(this.label(field)),
    })
  );
  protected readonly total = computed(() => this.store.fields().length);
  protected readonly requiredTotal = computed(
    () => this.store.fields().filter(field => field.required).length
  );
  protected readonly shownTotal = computed(() =>
    this.shown().reduce((sum, group) => sum + group.count, 0)
  );
  protected readonly issues = computed(() =>
    checkFields(
      this.store.fields(),
      page => this.engine.pageSize(page),
      field => this.context.recipientOf(field)?.key ?? null
    )
  );
  protected readonly selected = this.store.selectedIds;
  protected readonly key = fieldKey;

  protected showIssue(issue: FieldIssue): void {
    const field = this.store.byId().get(issue.fieldIds[0]);
    if (!field) return;
    this.store.select(issue.fieldIds[0]);
    this.context.revealField(field);
  }

  protected label(field: FieldInterfaceNew): string {
    return FIELD_TYPE_LABEL[field.type] ?? String(field.type);
  }

  protected icon(field: FieldInterfaceNew): string {
    return FIELD_TYPE_ICON[field.type] ?? 'crop_square';
  }

  protected initial(name: string | null): string {
    return (name ?? '').trim().charAt(0).toUpperCase() || '•';
  }

  protected toggle(key: string): void {
    const next = new Set(this.collapsed());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.collapsed.set(next);
  }
}
