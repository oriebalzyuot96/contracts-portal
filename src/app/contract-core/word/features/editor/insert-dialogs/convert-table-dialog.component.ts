import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import {
  COMMA_SEP,
  guessColumns,
  PARA_SEP,
  Separator,
  TAB_SEP,
} from '../../../engine/insert-blocks';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import {
  ConvertDirection,
  ConvertDirectionRef,
  SeparatorChoice,
} from '../../../core/enums/convert-table.enum';

const MAX_COLS = 63;
const SEPARATORS: Record<Exclude<SeparatorChoice, 'other'>, Separator> = {
  tab: TAB_SEP,
  comma: COMMA_SEP,
  paragraph: PARA_SEP,
};

/** Word's Convert Text to Table (separator and columns, guessed from the text) and Convert Table to Text (separator). */
@Component({
  selector: 'dc-wce-convert-table-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Segmented, TextField, TranslatePipe],
  templateUrl: './convert-table-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class ConvertTableDialog {
  protected readonly Direction = ConvertDirection;
  protected readonly Separator = SeparatorChoice;
  readonly direction = input.required<ConvertDirectionRef>();
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly source = this.session.editor?.textToTableSource() ?? [];
  protected readonly choice = signal<SeparatorChoice>(
    this.source.some(p => p.inlines.some(i => i.kind === 'tab'))
      ? SeparatorChoice.Tab
      : SeparatorChoice.Paragraph
  );
  protected readonly other = signal('-');
  /** Columns the user typed; until then the count follows the separator. */
  private readonly typedCols = signal<number | null>(null);
  protected readonly maxCols = MAX_COLS;

  protected readonly separator = computed<Separator>(() =>
    this.choice() === 'other'
      ? this.other()
      : SEPARATORS[this.choice() as Exclude<SeparatorChoice, 'other'>]
  );
  protected readonly cols = computed(
    () => this.typedCols() ?? Math.min(MAX_COLS, guessColumns(this.source, this.separator()))
  );
  protected readonly rows = computed(() => {
    const sep = this.separator();
    if (sep === PARA_SEP) return Math.ceil(this.source.length / this.cols());
    return this.source.length;
  });

  protected readonly choiceOptions: SegmentOption<SeparatorChoice>[] = [
    {
      value: SeparatorChoice.Tab,
      label: this.t('WORD_EDITOR_SEPARATOR_TABS'),
      testId: 'separator-tab',
    },
    {
      value: SeparatorChoice.Comma,
      label: this.t('WORD_EDITOR_SEPARATOR_COMMAS'),
      testId: 'separator-comma',
    },
    {
      value: SeparatorChoice.Paragraph,
      label: this.t('WORD_EDITOR_SEPARATOR_PARAGRAPHS'),
      testId: 'separator-paragraph',
    },
    {
      value: SeparatorChoice.Other,
      label: this.t('WORD_EDITOR_SEPARATOR_OTHER'),
      testId: 'separator-other',
    },
  ];

  protected pick(choice: SeparatorChoice) {
    this.choice.set(choice);
    this.typedCols.set(null);
  }

  protected setOther(text: string) {
    this.other.set([...text].pop() ?? '');
    this.typedCols.set(null);
  }

  protected setCols(text: string) {
    this.typedCols.set(Math.min(MAX_COLS, Math.max(1, Math.round(parseFloat(text) || 1))));
  }

  protected apply(): void {
    const sep = this.separator();
    if (!sep) return;
    if (this.direction() === 'toTable') this.commands.convertTextToTable(sep, this.cols());
    else this.commands.convertTableToText(sep);
    this.closed.emit();
  }
}
