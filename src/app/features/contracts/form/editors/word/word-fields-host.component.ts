import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { ContractEditorComponent } from '../../../../../contract-core/word/contract-editor/contract-editor.component';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import { ToastService } from '../../../../../shared/ui/toast/toast.service';
import { ContractFormState } from '../../contract-form.state';
import { EditorRecipient } from '../editor-recipient';

/** The company Word editor, unchanged, editing one wizard document and placing its fields. */
@Component({
  selector: 'app-word-fields-host',
  imports: [ContractEditorComponent],
  templateUrl: './word-fields-host.component.html',
  styleUrl: './word-fields-host.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordFieldsHostComponent {
  readonly docId = input.required<string>();
  readonly file = input.required<File>();
  readonly recipients = input.required<readonly EditorRecipient[]>();

  private readonly state = inject(ContractFormState);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);

  protected onChanged(changed: boolean): void {
    if (changed) this.state.markWordEdited(this.docId());
  }

  protected onError(): void {
    this.toast.error(this.i18n.t('fields.loadFailed', { name: this.file().name }));
  }
}
