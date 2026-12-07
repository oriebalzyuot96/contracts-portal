import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  inject,
  signal,
} from '@angular/core';
import {
  DEFAULT_FORMATTING,
  DEPARTMENTS,
  FieldType,
  Formatting,
  parsePageRange,
  SignatureField,
  Validation,
} from '../../../../engine/fields';
import { AlignMode } from '../../../../engine/field-store';
import { InspectorSection, PageLocation } from '../../../../core/enums/fields-tab.enum';
import { TextDirection } from '../../../../core/enums/text-direction.enum';
import { EditorSessionService } from '../../../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../../../core/services/feedback/feedback.service';
import { FieldsUiService } from '../../../../core/services/fields-ui/fields-ui.service';
import { I18nService } from '../../../../core/services/i18n/i18n.service';
import { FALLBACK_SIGNER_COLOR } from '../../../../shared/constants/field-ui.constants';
import { FieldTypeLabelPipe } from '../../../../shared/pipes/field-type-label.pipe';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../../shared/ui/button/button.component';
import { ColorField } from '../../../../shared/ui/color-field/color-field.component';
import { Dropdown } from '../../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../../shared/ui/dropdown/dropdown.types';
import { Icon } from '../../../../shared/ui/icon/icon.component';
import { IconName } from '../../../../shared/ui/icon/icon-name.enum';
import { Section } from '../../../../shared/ui/section/section.component';
import { Segmented } from '../../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../../shared/ui/segmented/segmented.types';
import { Slider } from '../../../../shared/ui/slider/slider.component';
import { Switch } from '../../../../shared/ui/switch/switch.component';
import { TextField } from '../../../../shared/ui/text-field/text-field.component';
import { Textarea } from '../../../../shared/ui/textarea/textarea.component';
import { AlignTool, TextAlignTool } from './models/field-inspector.model';
import { FieldBox, FieldFlag } from './types/field-inspector.types';
import { SoundService } from '../../../../core/services/sound/sound.service';
import { Cue } from '../../../../core/enums/cue.enum';
import { FieldBehaviour } from './behaviour/field-behaviour.component';
import { FIELD_INSPECTOR } from './field-inspector.token';

/** Types with a default value, a character limit and validation. */
const TEXTUAL: readonly FieldType[] = [
  'Text',
  'FullName',
  'Email',
  'Mobile',
  'JobTitle',
  'Company',
];
const WITH_OPTIONS: readonly FieldType[] = ['RadioGroup', 'Dropdown', 'MultiSelect'];
const DATES: readonly FieldType[] = ['SignDate', 'HijriDate'];
/** Types whose value is usually the same everywhere, so force apply makes sense. */
const FORCEABLE: readonly FieldType[] = [
  'Initials',
  'Signature',
  'Stamp',
  'FullName',
  'JobTitle',
  'Company',
  'Email',
  'Mobile',
  'Image',
];
const FIELD_FONTS = ['Arial', 'Tahoma', 'Times New Roman', 'Georgia', 'Verdana', 'Courier New'];
const FONT_MIN = 8;
const FONT_MAX = 40;

/** Settings of the selected fields, in collapsible sections: content, formatting, behaviour, placement. */
@Component({
  selector: 'dc-wce-field-inspector',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    ColorField,
    Dropdown,
    Icon,
    Section,
    Segmented,
    Slider,
    Switch,
    TextField,
    Textarea,
    TranslatePipe,
    FieldTypeLabelPipe,
    FieldBehaviour,
  ],
  templateUrl: './field-inspector.component.html',
  styleUrl: './field-inspector.component.scss',
  providers: [{ provide: FIELD_INSPECTOR, useExisting: forwardRef(() => FieldInspector) }],
})
export class FieldInspector {
  private readonly session = inject(EditorSessionService);
  private readonly ui = inject(FieldsUiService);
  private readonly i18n = inject(I18nService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  private readonly t = this.i18n.t.bind(this.i18n);

  readonly Section = InspectorSection;
  protected readonly Location = PageLocation;
  protected readonly fontMin = FONT_MIN;
  protected readonly fontMax = FONT_MAX;
  protected readonly location = signal(PageLocation.All);
  protected readonly rangeText = signal('');
  readonly confirmForce = signal<boolean | null>(null);
  protected readonly pages = this.session.pageCount;

  protected readonly store = computed(
    () => {
      this.session.fieldTick();
      return this.session.viewRef()?.store ?? null;
      // The store is the same object after every change: never equal, so readers re-run on each tick.
    },
    { equal: () => false }
  );
  protected readonly selected = computed(() => this.store()?.selected() ?? []);
  protected readonly field = computed<SignatureField | undefined>(() => this.selected()[0]);
  protected readonly signerOptions = computed<DropdownOption[]>(() =>
    (this.store()?.signers ?? []).map(s => ({ value: s.id, label: s.name }))
  );

  protected readonly validations: DropdownOption<Validation>[] = (
    [
      [Validation.None, 'WORD_EDITOR_VALIDATION_NONE'],
      [Validation.Email, 'WORD_EDITOR_VALIDATION_EMAIL'],
      [Validation.MobileSa, 'WORD_EDITOR_VALIDATION_MOBILE_SA'],
      [Validation.Number, 'WORD_EDITOR_VALIDATION_NUMBER'],
      [Validation.NationalId, 'WORD_EDITOR_VALIDATION_NATIONAL_ID'],
      [Validation.Iban, 'WORD_EDITOR_VALIDATION_IBAN'],
    ] as const
  ).map(([value, key]) => ({ value, label: this.t(key) }));
  protected readonly dateFormats: DropdownOption[] = [
    { value: 'd MMMM yyyy', label: this.t('WORD_EDITOR_DATE_SAMPLE_LONG') },
    { value: 'dd/MM/yyyy', label: '05/03/2026' },
    { value: 'yyyy-MM-dd', label: '2026-03-05' },
  ];
  protected readonly fonts: DropdownOption[] = FIELD_FONTS.map(f => ({ value: f, label: f }));
  protected readonly departments: DropdownOption[] = DEPARTMENTS.map(d => ({
    value: d.id,
    label: d.name,
  }));
  protected readonly shapes: SegmentOption<NonNullable<SignatureField['stampShape']>>[] = [
    { value: 'circle', label: this.t('WORD_EDITOR_STAMP_CIRCLE'), testId: 'stamp-circle' },
    { value: 'square', label: this.t('WORD_EDITOR_SQUARE'), testId: 'stamp-square' },
    { value: 'rectangle', label: this.t('WORD_EDITOR_RECTANGLE'), testId: 'stamp-rectangle' },
  ];
  protected readonly dirs: SegmentOption<NonNullable<SignatureField['dir']>>[] = [
    { value: 'auto', label: this.t('WORD_EDITOR_AUTO'), testId: 'field-dir-auto' },
    { value: 'rtl', label: this.t('WORD_EDITOR_DIR_FROM_RIGHT'), testId: 'field-dir-rtl' },
    { value: 'ltr', label: this.t('WORD_EDITOR_DIR_FROM_LEFT'), testId: 'field-dir-ltr' },
  ];
  protected readonly locations: SegmentOption<PageLocation>[] = [
    { value: PageLocation.All, label: this.t('WORD_EDITOR_ALL_PAGES'), testId: 'loc-all' },
    { value: PageLocation.First, label: this.t('WORD_EDITOR_FIRST_PAGE'), testId: 'loc-first' },
    { value: PageLocation.Last, label: this.t('WORD_EDITOR_LAST_PAGE'), testId: 'loc-last' },
    { value: PageLocation.Range, label: this.t('WORD_EDITOR_CUSTOM'), testId: 'loc-range' },
  ];
  private readonly rtl = this.i18n.dir === TextDirection.Rtl;
  /** Start and end follow the reading direction, so their glyphs do too. */
  protected readonly textAligns: TextAlignTool[] = [
    {
      value: 'start',
      icon: this.rtl ? IconName.AlignRight : IconName.AlignLeft,
      label: 'WORD_EDITOR_START_SHORT',
      testId: 'field-align-start',
    },
    {
      value: 'center',
      icon: IconName.AlignCenter,
      label: 'WORD_EDITOR_CENTER_SHORT',
      testId: 'field-align-center',
    },
    {
      value: 'end',
      icon: this.rtl ? IconName.AlignLeft : IconName.AlignRight,
      label: 'WORD_EDITOR_END_SHORT',
      testId: 'field-align-end',
    },
  ];
  protected readonly aligns: AlignTool[] = [
    { mode: AlignMode.Left, icon: IconName.AlignLeft, label: 'WORD_EDITOR_ALIGN_LEFT' },
    { mode: AlignMode.Center, icon: IconName.AlignCenter, label: 'WORD_EDITOR_CENTER_SHORT' },
    { mode: AlignMode.Right, icon: IconName.AlignRight, label: 'WORD_EDITOR_ALIGN_RIGHT' },
    { mode: AlignMode.Top, icon: IconName.AlignTop, label: 'WORD_EDITOR_ALIGN_TOP' },
    { mode: AlignMode.Middle, icon: IconName.AlignMiddle, label: 'WORD_EDITOR_ALIGN_MIDDLE' },
    { mode: AlignMode.Bottom, icon: IconName.AlignBottom, label: 'WORD_EDITOR_ALIGN_BOTTOM' },
  ];

  protected readonly rangeValid = computed(
    () =>
      this.location() !== PageLocation.Range ||
      !this.rangeText().trim() ||
      parsePageRange(this.rangeText(), this.pages()) !== null
  );
  protected readonly painting = computed(() => {
    this.session.fieldTick();
    return !!this.session.viewRef()?.painter;
  });

  open(section: InspectorSection): boolean {
    return this.ui.sections().has(section);
  }

  setOpen(section: InspectorSection, open: boolean) {
    this.ui.toggleSection(section, open);
  }

  protected color(f: SignatureField): string {
    return this.store()?.signer(f.signerId)?.color ?? FALLBACK_SIGNER_COLOR;
  }

  protected fmt(f: SignatureField): Formatting {
    return f.formatting ?? DEFAULT_FORMATTING;
  }

  protected isTextual(f: SignatureField) {
    return TEXTUAL.includes(f.type);
  }
  protected isDate(f: SignatureField) {
    return DATES.includes(f.type);
  }
  protected hasOptions(f: SignatureField) {
    return WITH_OPTIONS.includes(f.type);
  }
  forceable(f: SignatureField) {
    return FORCEABLE.includes(f.type);
  }
  all(key: FieldFlag) {
    return this.selected().every(f => !!f[key]);
  }

  protected optionList(f: SignatureField): DropdownOption[] {
    return (f.options ?? []).map(o => ({ value: o, label: o }));
  }

  protected setValidation(value: string) {
    this.set({ validation: value as Validation });
  }

  set(change: Partial<SignatureField>) {
    const store = this.store();
    store?.update(store.selection, () => change);
  }

  protected setFmt(change: Partial<Formatting>) {
    const store = this.store();
    store?.update(store.selection, f => ({
      formatting: { ...(f.formatting ?? DEFAULT_FORMATTING), ...change },
    }));
  }

  protected setNumber(key: FieldBox, text: string) {
    const v = Number(text);
    if (text.trim() && Number.isFinite(v)) this.set({ [key]: Math.max(0, v) });
  }

  protected setLimit(text: string) {
    this.set({ characterLimit: Number(text) || undefined });
  }

  protected setOptions(text: string) {
    this.set({
      options: text
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean),
    });
  }

  protected setChecked(on: boolean) {
    this.set({ checkedByDefault: on, value: on ? true : null });
  }

  /** The default value is also the starting value. */
  protected setDefault(v: string) {
    this.set({ defaultValue: v || undefined, value: v || null });
  }

  /** Live font size while the slider moves, without undo steps. */
  protected previewFont(size: number) {
    for (const f of this.selected()) {
      document
        .querySelector<HTMLElement>(`.dx-field[data-id="${f.id}"]`)
        ?.style.setProperty('font-size', `${(size * 96) / 72}px`);
    }
  }

  /** Keyboard-friendly way to move fields to another page. */
  protected moveToPage(text: string) {
    const page = Math.round(Number(text));
    if (!(page >= 1 && page <= this.pages())) return;
    this.set({ page });
    this.session.view?.scrollToPage(page);
  }

  askForce(on: boolean) {
    this.confirmForce.set(on);
  }

  applyForce() {
    this.set({ forceApply: !!this.confirmForce() });
    this.confirmForce.set(null);
  }

  /** The switch shows the pending choice while it waits for confirmation. */
  forceShown(): boolean {
    return this.confirmForce() ?? this.all('forceApply');
  }

  /** First and last page move the field itself; all pages and a range add linked copies. */
  protected place() {
    const store = this.store();
    const n = this.pages();
    if (!store) return;
    const loc = this.location();
    if (loc === PageLocation.First || loc === PageLocation.Last) {
      const page = loc === PageLocation.First ? 1 : n;
      this.set({ page });
      this.session.view?.scrollToPage(page);
      this.feedback.info('WORD_EDITOR_MOVED_TO_PAGE', { n: page });
      return;
    }
    const pages =
      loc === PageLocation.All
        ? Array.from({ length: n }, (_, i) => i + 1)
        : (parsePageRange(this.rangeText(), n) ?? []);
    this.feedback.info('WORD_EDITOR_COPIED_TO_PAGES', { n: store.placeOnPages(pages) });
  }

  protected align(mode: AlignMode) {
    this.store()?.align(mode);
    this.sound.play(Cue.Snap);
  }

  protected distribute(axis: 'x' | 'y') {
    this.store()?.distribute(axis);
    this.sound.play(Cue.Snap);
  }

  protected duplicate() {
    this.store()?.duplicate();
  }

  protected remove() {
    this.store()?.remove();
    this.ui.closeSheet();
  }

  /** Format painter: click other fields to give them this field's look; Esc ends it. */
  protected paint() {
    const view = this.session.view;
    if (!view) return;
    view.painter = view.painter ? null : (this.field()?.id ?? null);
    if (view.painter) this.feedback.info('WORD_EDITOR_PAINTER_ON');
    this.session.refreshFields();
  }
}
