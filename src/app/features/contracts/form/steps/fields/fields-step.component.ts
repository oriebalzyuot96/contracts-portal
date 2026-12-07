import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { EditorStylesService } from '../../../../../core/editors/editor-styles.service';
import { TranslatePipe } from '../../../../../core/i18n/translate.pipe';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { EmptyStateComponent } from '../../../../../shared/ui/empty-state/empty-state.component';
import { IconComponent } from '../../../../../shared/ui/icon/icon.component';
import { TabsComponent } from '../../../../../shared/ui/tabs/tabs.component';
import { TabItem } from '../../../../../shared/ui/tabs/tabs.types';
import { getTagColorConfig } from '../../../../../shared/utils/color-utils';
import { ContractFormState } from '../../contract-form.state';
import { EditorRecipient } from '../../editors/editor-recipient';
import { PdfFieldsHostComponent } from '../../editors/pdf/pdf-fields-host.component';
import { WordFieldsHostComponent } from '../../editors/word/word-fields-host.component';

const PDF = /\.pdf$/i;

@Component({
  selector: 'app-fields-step',
  imports: [TabsComponent, EmptyStateComponent, IconComponent, TranslatePipe, PdfFieldsHostComponent, WordFieldsHostComponent],
  templateUrl: './fields-step.component.html',
  styleUrl: './fields-step.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FieldsStepComponent {
  protected readonly state = inject(ContractFormState);
  private readonly i18n = inject(I18nService);
  protected readonly stylesReady = inject(EditorStylesService).ensure();

  protected readonly docs = computed(() => this.state.model().documents);
  protected readonly active = linkedSignal<string>(() => this.docs()[0]?.id ?? '');
  protected readonly tabs = computed<TabItem<string>[]>(() =>
    this.docs().map(d => ({ id: d.id, label: d.name, icon: 'file', count: this.state.pdfFields()[d.id]?.length || undefined })),
  );
  protected readonly doc = computed(() => this.docs().find(d => d.id === this.active()));
  protected readonly file = computed(() => this.state.files().get(this.active()));
  protected readonly isPdf = computed(() => PDF.test(this.doc()?.name ?? ''));
  protected readonly fieldCount = computed(() => this.state.pdfFields()[this.active()]?.length ?? 0);
  protected readonly edited = computed(() => this.state.wordEdited().has(this.active()));

  protected readonly recipients = computed<EditorRecipient[]>(() =>
    this.state.model().recipients.map((r, i) => ({
      id: r.id,
      name: r.name.trim() || r.email.trim() || this.i18n.t('fields.document'),
      idNumber: r.idNumber.trim(),
      color: getTagColorConfig(i).color,
      background: getTagColorConfig(i).bgColor,
    })),
  );
}
