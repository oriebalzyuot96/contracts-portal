import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { FIELD_TYPE_LABEL } from '../../../../constants/fields-list.constants';
import {
  FORM_IMPORT_FILE_ERROR_KEY,
  FORM_IMPORT_SKIP_KEY,
} from '../../../../constants/form-import.constants';
import { FormImportSource } from '../../../../enums/form-import-source.enum';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { FormImportStage } from '../../../../enums/form-import-stage.enum';
import { FormImportService } from '../../services/form-import/form-import.service';

/** Refused fields named in the summary at most; the count already gives the rest. */
const NAMED_AT_MOST = 10;

/**
 * Asked when a PDF arrives with its own form fields: lists them, all ticked, so the person keeps
 * only the ones they want, then adds those as the editor's fields (for the selected recipient),
 * optionally taking the file's own fields out, or not now. A field the screen would refuse shows
 * unticked with the reason. Then says how many were added and how many the field rules refused.
 * Opened to take the fields of another PDF, it asks for that file first and lists its fields.
 */
@Component({
  selector: 'dc-pdf-form-import-panel',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './form-import-panel.component.html',
  styleUrl: './form-import-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormImportPanelComponent extends FeatureDialog {
  protected readonly service = inject(FormImportService);
  protected readonly Stage = FormImportStage;
  protected readonly typeLabel = FIELD_TYPE_LABEL;
  protected readonly skipKey = FORM_IMPORT_SKIP_KEY;
  protected readonly fileErrorKey = FORM_IMPORT_FILE_ERROR_KEY;
  private readonly translate = inject(TranslateService);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('file');
  private askedForFile = false;

  protected readonly fromOtherFile = computed(
    () => this.service.source() === FormImportSource.OtherFile
  );
  /** Fields were found: the title says so; while picking, reading or with none, it names the tool. */
  protected readonly foundFields = computed(() => {
    const stage = this.service.stage();
    return (
      stage === FormImportStage.Offered ||
      stage === FormImportStage.Adding ||
      stage === FormImportStage.Done ||
      stage === FormImportStage.Failed
    );
  });
  /** The file picker shows while waiting for a file and after one could not be used. */
  protected readonly offersPicker = computed(() => {
    const stage = this.service.stage();
    if (stage === FormImportStage.Pick || stage === FormImportStage.Unreadable) return true;
    return stage === FormImportStage.Empty && this.fromOtherFile();
  });

  constructor() {
    super();
    effect(() => {
      const input = this.fileInput();
      const waiting = this.service.stage() === FormImportStage.Pick;
      if (!waiting) this.askedForFile = false;
      else if (input && !this.askedForFile) {
        this.askedForFile = true;
        input.nativeElement.click();
      }
    });
  }

  protected readonly allTicked = computed(
    () => this.service.addable().length > 0 && this.service.chosen().length === this.service.addable().length
  );
  protected readonly someTicked = computed(() => this.service.chosen().length > 0 && !this.allTicked());
  protected readonly cannotAdd = computed(() => this.service.busy() || !this.service.chosen().length);

  /** The refused fields as "label (kind)", listed in the screen's language. */
  protected readonly refusedNames = computed(() => {
    const fields = this.service.outcome()?.refusedFields ?? [];
    if (!fields.length) return '';
    const names = fields.slice(0, NAMED_AT_MOST).map(field => {
      const kind = this.translate.instant(FIELD_TYPE_LABEL[field.type]);
      return field.label ? `${field.label} (${kind})` : kind;
    });
    if (fields.length > NAMED_AT_MOST) names.push('…');
    return names.join(this.translate.getCurrentLang() === 'ar' ? '، ' : ', ');
  });

  protected override close(): void {
    if (this.service.busy()) return;
    if (this.service.stage() === FormImportStage.Offered) this.service.decline();
    else this.service.release();
    super.close();
  }

  protected onFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.service.readFile(file);
  }

  protected onRemoveOriginals(input: HTMLInputElement): void {
    this.service.removeOriginals.set(input.checked);
  }

  protected onTick(id: number, input: HTMLInputElement): void {
    this.service.tick(id, input.checked);
  }

  protected onTickAll(input: HTMLInputElement): void {
    this.service.tickAll(input.checked);
  }

  protected add(): void {
    if (this.cannotAdd()) return;
    void this.service.add();
  }
}
