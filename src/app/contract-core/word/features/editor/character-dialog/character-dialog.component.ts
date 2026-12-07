import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CharNumber, CharTab } from '../../../core/enums/char-dialog.enum';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import {
  CharCase,
  CharFormat,
  charFormatChanges,
  CharPosition,
  CharRelief,
  CharStrike,
  DEFAULT_OFFSET,
} from '../../../engine/char-format';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { Slider } from '../../../shared/ui/slider/slider.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { charPreviewStyle, readCharNumber } from './character-dialog.util';

/** Samples of each script for the preview; they show the fonts, not the interface language. */
const LATIN_SAMPLE = 'AaBbYyZz 123';
const ARABIC_SAMPLE = 'أبجد هوز ١٢٣';

/**
 * Word's Font dialog (Collabora's Format > Character) for the selected text: the font of Latin and
 * of Arabic text, colour with transparency, effects, position and scale, spacing and kerning, and
 * the character border and shading, with a live sample. Only the settings changed here are
 * written, as one undo step.
 */
@Component({
  selector: 'dc-wce-character-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    Checkbox,
    ColorField,
    Dialog,
    Dropdown,
    Segmented,
    Slider,
    TextField,
    TranslatePipe,
  ],
  templateUrl: './character-dialog.component.html',
  styleUrl: './character-dialog.component.scss',
})
export class CharacterDialog {
  protected readonly Tab = CharTab;
  protected readonly Num = CharNumber;
  protected readonly Position = CharPosition;
  protected readonly latinSample = LATIN_SAMPLE;
  protected readonly arabicSample = ARABIC_SAMPLE;
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly initial: CharFormat = this.session.editor!.characterFormat();
  protected readonly f = signal<CharFormat>({ ...this.initial });
  protected readonly tab = signal(CharTab.Font);
  protected readonly rtl = this.session.fmt().rtl;
  /** Hiding needs text to hide: at a bare caret only hidden text next to it can be shown again. */
  protected readonly hiddenLocked = !!this.session.editor?.collapsed && !this.initial.hidden;
  protected readonly fonts = this.session.fontOptions;

  protected readonly tabOptions: SegmentOption<CharTab>[] = [
    { value: CharTab.Font, label: this.t('WORD_EDITOR_CHAR_TAB_FONT'), testId: 'char-tab-font' },
    {
      value: CharTab.Effects,
      label: this.t('WORD_EDITOR_CHAR_TAB_EFFECTS'),
      testId: 'char-tab-effects',
    },
    {
      value: CharTab.Position,
      label: this.t('WORD_EDITOR_CHAR_TAB_POSITION'),
      testId: 'char-tab-position',
    },
    {
      value: CharTab.Border,
      label: this.t('WORD_EDITOR_CHAR_TAB_BORDER'),
      testId: 'char-tab-border',
    },
  ];
  protected readonly strikeOptions: SegmentOption<CharStrike>[] = [
    { value: CharStrike.None, label: this.t('WORD_EDITOR_CHAR_NONE'), testId: 'char-strike-none' },
    {
      value: CharStrike.Single,
      label: this.t('WORD_EDITOR_CHAR_SINGLE'),
      testId: 'char-strike-single',
    },
    {
      value: CharStrike.Double,
      label: this.t('WORD_EDITOR_CHAR_DOUBLE'),
      testId: 'char-strike-double',
    },
  ];
  protected readonly caseOptions: SegmentOption<CharCase>[] = [
    { value: CharCase.None, label: this.t('WORD_EDITOR_CHAR_NONE'), testId: 'char-case-none' },
    { value: CharCase.Caps, label: this.t('WORD_EDITOR_CHAR_CAPS'), testId: 'char-case-caps' },
    {
      value: CharCase.SmallCaps,
      label: this.t('WORD_EDITOR_CHAR_SMALL_CAPS'),
      testId: 'char-case-small',
    },
  ];
  protected readonly reliefOptions: SegmentOption<CharRelief>[] = [
    { value: CharRelief.None, label: this.t('WORD_EDITOR_CHAR_NONE'), testId: 'char-relief-none' },
    {
      value: CharRelief.Emboss,
      label: this.t('WORD_EDITOR_CHAR_EMBOSS'),
      testId: 'char-relief-emboss',
    },
    {
      value: CharRelief.Engrave,
      label: this.t('WORD_EDITOR_CHAR_ENGRAVE'),
      testId: 'char-relief-engrave',
    },
  ];
  protected readonly positionOptions: DropdownOption<CharPosition>[] = [
    { value: CharPosition.Normal, label: this.t('WORD_EDITOR_CHAR_POS_NORMAL') },
    { value: CharPosition.Superscript, label: this.t('WORD_EDITOR_SUPERSCRIPT') },
    { value: CharPosition.Subscript, label: this.t('WORD_EDITOR_SUBSCRIPT') },
    { value: CharPosition.Raised, label: this.t('WORD_EDITOR_CHAR_POS_RAISED') },
    { value: CharPosition.Lowered, label: this.t('WORD_EDITOR_CHAR_POS_LOWERED') },
  ];

  protected readonly latinLook = computed(() => charPreviewStyle(this.f(), false));
  protected readonly arabicLook = computed(() => charPreviewStyle(this.f(), true));
  protected readonly changes = computed(() => charFormatChanges(this.initial, this.f()));
  protected readonly changed = computed(() => Object.keys(this.changes()).length > 0);
  protected readonly shifted = computed(
    () => this.f().position === CharPosition.Raised || this.f().position === CharPosition.Lowered
  );

  protected set<K extends keyof CharFormat>(key: K, value: CharFormat[K]): void {
    this.f.update(f => ({ ...f, [key]: value }));
  }

  protected setPosition(position: CharPosition): void {
    this.f.update(f => ({ ...f, position, offset: f.offset || DEFAULT_OFFSET }));
  }

  protected setNumber(field: CharNumber, text: string): void {
    const n = readCharNumber(field, text);
    if (n === null) return;
    this.f.update(f => ({ ...f, [field]: n }));
  }

  protected setKerning(on: boolean): void {
    this.set('kern', on ? Math.round(this.f().size) || 1 : 0);
  }

  protected hex(value: string): string {
    return value.replace('#', '').slice(0, 6).toUpperCase();
  }

  protected apply(): void {
    const changes = this.changes();
    if (Object.keys(changes).length) this.commands.applyCharacter(changes);
    this.closed.emit();
  }
}
