import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ParagraphFormat } from '../../../engine/editor';
import { TWIPS_PER_CM } from '../../../engine/page-setup';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { ParagraphLength } from '../../../core/enums/paragraph-dialog.enum';
import { IndentSpecial } from '../../../core/enums/paragraph-dialog.enum';

const TWIPS_PER_PT = 20;
/** Word's default first-line or hanging indent, 1.27 cm. */
const DEFAULT_SPECIAL = Math.round(1.27 * TWIPS_PER_CM);
const round = (n: number) => Math.round(n * 100) / 100;
const KEYS: (keyof ParagraphFormat)[] = [
  'before',
  'after',
  'line',
  'start',
  'end',
  'firstLine',
  'keepNext',
  'keepLines',
  'pageBreakBefore',
  'widowControl',
  'border',
  'shading',
];

/**
 * Word's Paragraph dialog for the selected paragraphs: indents (start, end, first line or
 * hanging), spacing before and after, line spacing, and how the paragraph breaks across pages.
 * Only the settings changed here are written, as one undo step.
 */
@Component({
  selector: 'dc-wce-paragraph-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ColorField, Dialog, Dropdown, Segmented, TextField, TranslatePipe],
  templateUrl: './paragraph-dialog.component.html',
  styleUrl: './paragraph-dialog.component.scss',
})
export class ParagraphDialog {
  protected readonly Length = ParagraphLength;
  protected readonly Special = IndentSpecial;
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly initial: ParagraphFormat = this.session.editor!.paragraphFormat();
  protected readonly f = signal<ParagraphFormat>({ ...this.initial });
  protected readonly rtl = this.session.fmt().rtl;

  protected readonly specialOptions: SegmentOption<IndentSpecial>[] = [
    {
      value: IndentSpecial.None,
      label: this.t('WORD_EDITOR_PARA_SPECIAL_NONE'),
      testId: 'para-special-none',
    },
    {
      value: IndentSpecial.First,
      label: this.t('WORD_EDITOR_PARA_FIRST_LINE'),
      testId: 'para-special-first',
    },
    {
      value: IndentSpecial.Hanging,
      label: this.t('WORD_EDITOR_PARA_HANGING'),
      testId: 'para-special-hanging',
    },
  ];
  protected readonly lineOptions: DropdownOption<number>[] = [
    { value: 240, label: this.t('WORD_EDITOR_LINE_SINGLE') },
    { value: 276, label: '1.15' },
    { value: 360, label: '1.5' },
    { value: 480, label: this.t('WORD_EDITOR_LINE_DOUBLE') },
  ];

  protected readonly special = computed<IndentSpecial>(() =>
    this.f().firstLine > 0
      ? IndentSpecial.First
      : this.f().firstLine < 0
        ? IndentSpecial.Hanging
        : IndentSpecial.None
  );
  /** The number fields, in centimetres and points. */
  protected readonly shown = computed(() => {
    const f = this.f();
    return {
      start: round(f.start / TWIPS_PER_CM),
      end: round(f.end / TWIPS_PER_CM),
      by: round(Math.abs(f.firstLine) / TWIPS_PER_CM),
      before: round(f.before / TWIPS_PER_PT),
      after: round(f.after / TWIPS_PER_PT),
    };
  });
  /** Sample lines laid out with the settings, like the preview of Word's dialog. */
  protected readonly look = computed(() => {
    const f = this.f();
    const px = (twips: number) => `${twips / 15}px`;
    return {
      'padding-inline-start': px(Math.max(f.start, -f.firstLine)),
      'padding-inline-end': px(f.end),
      'text-indent': px(f.firstLine),
      'margin-block': `${px(f.before)} ${px(f.after)}`,
      'line-height': String((f.line / 240) * 1.2),
      border: f.border ? `1px solid #${f.border}` : 'none',
      background: f.shading ? '#' + f.shading : 'transparent',
      padding: f.border || f.shading ? '2px 4px' : '0',
    };
  });
  protected readonly changed = computed(() => KEYS.some(k => this.f()[k] !== this.initial[k]));

  protected setLength(field: ParagraphLength, text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(n)) return;
    const cm = Math.round(Math.max(0, n) * TWIPS_PER_CM);
    const pt = Math.round(Math.max(0, n) * TWIPS_PER_PT);
    const special = this.special();
    this.f.update(f => {
      switch (field) {
        case ParagraphLength.Start:
          return { ...f, start: cm };
        case ParagraphLength.End:
          return { ...f, end: cm };
        case ParagraphLength.Before:
          return { ...f, before: pt };
        case ParagraphLength.After:
          return { ...f, after: pt };
        case ParagraphLength.By:
          return {
            ...f,
            start: special === IndentSpecial.Hanging ? Math.max(f.start, cm) : f.start,
            firstLine:
              special === IndentSpecial.Hanging ? -cm : special === IndentSpecial.First ? cm : 0,
          };
      }
    });
  }

  protected setSpecial(kind: IndentSpecial): void {
    const by = Math.abs(this.f().firstLine) || DEFAULT_SPECIAL;
    this.f.update(f => ({
      ...f,
      start: kind === IndentSpecial.Hanging ? Math.max(f.start, by) : f.start,
      firstLine: kind === IndentSpecial.None ? 0 : kind === IndentSpecial.First ? by : -by,
    }));
  }

  protected set<K extends keyof ParagraphFormat>(key: K, value: ParagraphFormat[K]): void {
    this.f.update(f => ({ ...f, [key]: value }));
  }

  protected hex(value: string): string {
    return value.replace('#', '').toUpperCase();
  }

  protected apply(): void {
    const now = this.f();
    const changes = Object.fromEntries(
      KEYS.filter(k => now[k] !== this.initial[k]).map(k => [k, now[k]])
    ) as Partial<ParagraphFormat>;
    if (Object.keys(changes).length) this.commands.applyParagraph(changes);
    this.closed.emit();
  }
}
