import { ChangeDetectionStrategy, Component, computed, inject, input, signal, untracked, viewChild } from '@angular/core';
import { PdfEditorComponent } from '../../../../../contract-core/pdf-editor/pdf-editor.component';
import { PDF_EDITOR_SCREENS } from '../../../../../contract-core/pdf-editor/pdf-features';
import { DetectAddResult } from '../../../../../contract-core/pdf-editor/models/detect-add-result.model';
import { DetectedField } from '../../../../../contract-core/pdf-editor/models/detected-field.model';
import { PdfMenuRecipient } from '../../../../../contract-core/pdf-editor/models/menu-pdf-menu-recipient.model';
import { FileType } from '../../../../../contract-core/pdf-shared/enums/file-type.enum';
import { FieldInterfaceNew } from '../../../../../contract-core/pdf-shared/models/field.model';
import { I18nService } from '../../../../../core/i18n/i18n.service';
import {
  PDF_EDITOR_EVENTS,
  PdfEditorEventBusService,
} from '../../../../../shared/components/document/pdf-editor-bus/pdf-editor-event-bus.service';
import { ConfirmService } from '../../../../../shared/ui/confirm/confirm.service';
import { getTagColorConfig } from '../../../../../shared/utils/color-utils';
import { ContractFormState } from '../../contract-form.state';
import { EditorRecipient } from '../editor-recipient';
import { newPdfField } from './pdf-new-field';

const SELF_KEY = 'self';

/** The company PDF editor, unchanged, placing fields on one wizard document. */
@Component({
  selector: 'app-pdf-fields-host',
  imports: [PdfEditorComponent],
  templateUrl: './pdf-fields-host.component.html',
  styleUrl: './pdf-fields-host.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PdfFieldsHostComponent {
  readonly docId = input.required<string>();
  readonly file = input.required<File>();
  readonly recipients = input.required<readonly EditorRecipient[]>();

  private readonly state = inject(ContractFormState);
  private readonly confirm = inject(ConfirmService);
  private readonly bus = inject(PdfEditorEventBusService);
  protected readonly i18n = inject(I18nService);
  protected readonly FileType = FileType;
  protected readonly features = PDF_EDITOR_SCREENS.uploadTemplate;
  private readonly current = signal(SELF_KEY);
  private readonly editor = viewChild(PdfEditorComponent);

  /** The editor revokes this blob URL when it is destroyed. */
  protected readonly url = computed(() => URL.createObjectURL(this.file()));
  /** Read once per document: the editor owns the fields while it is open. */
  protected readonly existing = computed(() => {
    const id = this.docId();
    return untracked(() => this.state.pdfFields()[id] ?? []);
  });

  protected readonly menuRecipients = computed<PdfMenuRecipient[]>(() => [
    {
      key: SELF_KEY,
      name: this.i18n.t('fields.prefilledByYou'),
      color: getTagColorConfig(9).color,
      current: this.current() === SELF_KEY,
      movable: false,
      prefilled: true,
      filledBy: [SELF_KEY],
    },
    ...this.recipients().map(r => ({
      key: r.id,
      name: r.name,
      color: r.color,
      current: this.current() === r.id,
      filledBy: [r.idNumber].filter(Boolean),
    })),
  ]);
  protected readonly detectColor = computed(() => this.menuRecipients().find(r => r.current)?.color ?? null);

  protected readonly pick = (key: string): void => this.current.set(key);
  protected readonly save = (fields: FieldInterfaceNew[]): void => this.state.setPdfFields(this.docId(), fields);
  protected readonly select = (): void => undefined;
  protected readonly settings = (): void => undefined;

  /** Boxes drawn or suggestions accepted become fields of the recipient picked in the editor menu. */
  protected readonly accept = async (found: readonly DetectedField[]): Promise<DetectAddResult> => {
    const key = this.current();
    const self = key === SELF_KEY;
    const recipient = this.recipients().find(r => r.id === key);
    const tone = getTagColorConfig(9);
    const owner = {
      filledBy: self ? SELF_KEY : (recipient?.idNumber ?? key),
      color: self ? tone.color : (recipient?.color ?? tone.color),
      background: self ? tone.bgColor : (recipient?.background ?? tone.bgColor),
      required: !self,
    };
    const fields = found.map(item => newPdfField(item, owner));
    if (fields.length) this.bus.emit(PDF_EDITOR_EVENTS.ADD_FIELD, fields);
    this.syncLater();
    return { added: fields.length, refusedTypes: [] };
  };
  protected readonly deleteOne = (field: FieldInterfaceNew): void => void this.remove([field.id]);
  protected readonly deleteMany = (ids: string[]): void => void this.remove(ids);

  /** The editor leaves deleting to its host: it removes the fields once the host sends them back. */
  private async remove(ids: string[]): Promise<void> {
    if (!ids.length) return;
    const answer = await this.confirm.ask({
      heading: this.i18n.t('fields.deleteTitle', { count: ids.length }),
      text: this.i18n.t('fields.deleteText'),
      confirmLabel: this.i18n.t('departments.action.delete'),
      danger: true,
    });
    if (!answer.confirmed) return;
    this.bus.emit(PDF_EDITOR_EVENTS.DELETE_FIELD, [...ids]);
    this.syncLater();
  }

  /** Adding or removing through the bus does not raise the editor's save, so the step reads the fields back. */
  private syncLater(): void {
    setTimeout(() => {
      const editor = this.editor();
      if (editor) this.save(editor.getCurrentFields());
    });
  }
}
