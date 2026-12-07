import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ReferencesService } from '../../../core/services/references/references.service';
import {
  CAPTION_LABELS,
  CaptionNumbering,
  CaptionPosition,
  formatNumber,
  numberingSwitch,
} from '../../../engine/references';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

const MAX_LABEL = 40;
const MAX_TEXT = 255;

/** Word's Insert Caption: label (built-in, Arabic or a new one), text, position and numbering. */
@Component({
  selector: 'dc-wce-caption-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, Segmented, TextField, TranslatePipe],
  templateUrl: './caption-dialog.component.html',
  styleUrl: '../insert-dialogs/insert-dialogs.scss',
})
export class CaptionDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly references = inject(ReferencesService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly editor = this.session.editor;
  protected readonly label = signal(
    this.editor?.suggestedCaptionLabel(this.session.captionObject()) ?? 'Figure'
  );
  protected readonly custom = signal('');
  protected readonly text = signal('');
  protected readonly position = signal<CaptionPosition>(
    this.editor?.cellAt() && !this.session.captionObject()
      ? CaptionPosition.Above
      : CaptionPosition.Below
  );
  protected readonly numbering = signal<CaptionNumbering>(
    /[؀-ۿ]/.test(this.label()) ? CaptionNumbering.ArabicIndic : CaptionNumbering.Arabic
  );
  protected readonly maxLabel = MAX_LABEL;
  protected readonly maxText = MAX_TEXT;

  protected readonly labelOptions = [
    ...new Set([...CAPTION_LABELS, ...(this.editor?.captionLabels() ?? [])]),
  ].map(l => ({ value: l, label: l, testId: 'caption-label-' + l }));
  protected readonly positionOptions: SegmentOption<CaptionPosition>[] = [
    {
      value: CaptionPosition.Above,
      label: this.t('WORD_EDITOR_CAPTION_ABOVE'),
      testId: 'caption-above',
    },
    {
      value: CaptionPosition.Below,
      label: this.t('WORD_EDITOR_CAPTION_BELOW'),
      testId: 'caption-below',
    },
  ];
  protected readonly chosen = computed(() => this.custom().trim() || this.label());
  protected readonly numberingOptions = computed<SegmentOption<CaptionNumbering>[]>(() =>
    (['arabic', 'arabicIndic', 'letters'] as CaptionNumbering[]).map(n => ({
      value: n,
      label: [1, 2, 3].map(i => formatNumber(i, numberingSwitch(n, this.chosen()))).join('، '),
      testId: 'caption-numbering-' + n,
    }))
  );
  protected readonly preview = computed(() => {
    const n = formatNumber(1, numberingSwitch(this.numbering(), this.chosen()));
    const text = this.text().trim();
    return `${this.chosen()} ${n}${text ? ': ' + text : ''}`;
  });
  protected readonly rtl = computed(() => /[؀-ۿ]/.test(this.preview()));

  protected apply(): void {
    if (
      this.references.insertCaption({
        label: this.chosen(),
        numbering: this.numbering(),
        position: this.position(),
        text: this.text(),
      })
    )
      this.closed.emit();
  }
}
