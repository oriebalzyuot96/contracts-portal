import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { MarginPreset, PageOrientation, PageSetupScope, PaperSize } from '../../../core/enums/page-setup.enum';
import { PageSetupRequest, PageSetupValues } from '../../../core/models/page-setup.models';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { PageSetupService } from '../../../core/services/page-setup/page-setup.service';
import { MARGINS_CM, MAX_PAPER_CM, MIN_PAPER_CM, MIN_TEXT_CM, PAPER_CM } from '../../../shared/constants/page-setup.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { PageFillSection } from './page-fill.component';
import { PageSetupField } from './enums/page-setup-field.enum';

/** Values match within this many centimetres. */
const SAME_CM = 0.02;
const near = (a: number, b: number) => Math.abs(a - b) <= SAME_CM;

/**
 * Page setup like Word's dialog: paper size (presets or custom centimetres), orientation, margins
 * (presets or custom top, bottom, start, end), for this section or the whole document. Fields keep
 * their point positions; the dialog warns when some would fall outside the new page.
 */
@Component({
  selector: 'dc-wce-page-setup-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ColorField, Dialog, Dropdown, PageFillSection, Segmented, TextField, TranslatePipe],
  templateUrl: './page-setup-dialog.component.html',
  styleUrl: './page-setup-dialog.component.scss',
})
export class PageSetupDialog {
  readonly request = input.required<PageSetupRequest>();
  readonly closed = output<void>();
  private readonly setup = inject(PageSetupService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);

  /** The values being edited, reset whenever the dialog opens on another section. */
  protected readonly values = linkedSignal<PageSetupValues>(() => ({ ...this.request().values }));
  protected readonly scope = linkedSignal<PageSetupScope>(() => (this.request().sections > 1 ? PageSetupScope.Section : PageSetupScope.Document));
  protected readonly Field = PageSetupField;
  protected readonly Paper = PaperSize;
  protected readonly Margins = MarginPreset;

  protected readonly paperOptions: DropdownOption<PaperSize>[] = [
    { value: PaperSize.A3, label: 'A3 (29.7 × 42 cm)', testId: 'paper-a3' },
    { value: PaperSize.A4, label: 'A4 (21 × 29.7 cm)', testId: 'paper-a4' },
    { value: PaperSize.A5, label: 'A5 (14.8 × 21 cm)', testId: 'paper-a5' },
    { value: PaperSize.B4, label: 'B4 (25 × 35.3 cm)', testId: 'paper-b4' },
    { value: PaperSize.B5, label: 'B5 (17.6 × 25 cm)', testId: 'paper-b5' },
    { value: PaperSize.Letter, label: 'Letter (21.59 × 27.94 cm)', testId: 'paper-letter' },
    { value: PaperSize.Legal, label: 'Legal (21.59 × 35.56 cm)', testId: 'paper-legal' },
    { value: PaperSize.Tabloid, label: 'Tabloid (27.94 × 43.18 cm)', testId: 'paper-tabloid' },
    { value: PaperSize.Executive, label: 'Executive (18.42 × 26.67 cm)', testId: 'paper-executive' },
    { value: PaperSize.Custom, label: this.t('WORD_EDITOR_PAGE_SETUP_CUSTOM'), testId: 'paper-custom' },
  ];
  protected readonly marginOptions: DropdownOption<MarginPreset>[] = [
    { value: MarginPreset.Normal, label: this.t('WORD_EDITOR_PAGE_MARGINS_NORMAL'), testId: 'margins-normal' },
    { value: MarginPreset.Narrow, label: this.t('WORD_EDITOR_PAGE_MARGINS_NARROW'), testId: 'margins-narrow' },
    { value: MarginPreset.Moderate, label: this.t('WORD_EDITOR_PAGE_MARGINS_MODERATE'), testId: 'margins-moderate' },
    { value: MarginPreset.Wide, label: this.t('WORD_EDITOR_PAGE_MARGINS_WIDE'), testId: 'margins-wide' },
    { value: MarginPreset.Mirrored, label: this.t('WORD_EDITOR_PAGE_MARGINS_MIRRORED'), testId: 'margins-mirrored' },
    { value: MarginPreset.Custom, label: this.t('WORD_EDITOR_PAGE_SETUP_CUSTOM'), testId: 'margins-custom' },
  ];
  protected readonly orientationOptions: SegmentOption<PageOrientation>[] = [
    { value: PageOrientation.Portrait, label: this.t('WORD_EDITOR_PAGE_PORTRAIT'), testId: 'orientation-portrait' },
    { value: PageOrientation.Landscape, label: this.t('WORD_EDITOR_PAGE_LANDSCAPE'), testId: 'orientation-landscape' },
  ];
  protected readonly scopeOptions = computed<DropdownOption<PageSetupScope>[]>(() => [
    { value: PageSetupScope.Section, label: this.t('WORD_EDITOR_PAGE_SETUP_THIS_SECTION'), testId: 'scope-section' },
    { value: PageSetupScope.Document, label: this.t('WORD_EDITOR_PAGE_SETUP_WHOLE_DOCUMENT'), testId: 'scope-document' },
    { value: PageSetupScope.FromHere, label: this.t('WORD_EDITOR_PAGE_SETUP_FROM_HERE'), testId: 'scope-here' },
    ...(this.request().hasSelection ? [{ value: PageSetupScope.Selection, label: this.t('WORD_EDITOR_PAGE_SETUP_SELECTION'), testId: 'scope-selection' }] : []),
  ]);
  protected readonly gutterOptions: SegmentOption<PageSetupValues['gutterPosition']>[] = [
    { value: 'side', label: this.t('WORD_EDITOR_PAGE_GUTTER_SIDE'), testId: 'gutter-side' },
    { value: 'top', label: this.t('WORD_EDITOR_PAGE_GUTTER_TOP'), testId: 'gutter-top' },
  ];
  protected readonly vAlignOptions: DropdownOption<PageSetupValues['vAlign']>[] = [
    { value: 'top', label: this.t('WORD_EDITOR_PAGE_VALIGN_TOP'), testId: 'valign-top' },
    { value: 'center', label: this.t('WORD_EDITOR_PAGE_VALIGN_CENTER'), testId: 'valign-center' },
    { value: 'bottom', label: this.t('WORD_EDITOR_PAGE_VALIGN_BOTTOM'), testId: 'valign-bottom' },
    { value: 'both', label: this.t('WORD_EDITOR_PAGE_VALIGN_JUSTIFIED'), testId: 'valign-both' },
  ];

  protected readonly numberFormatOptions: DropdownOption<string>[] = [
    { value: 'decimal', label: '1, 2, 3', testId: 'number-format-decimal' },
    { value: 'lowerRoman', label: 'i, ii, iii', testId: 'number-format-lower-roman' },
    { value: 'upperRoman', label: 'I, II, III', testId: 'number-format-upper-roman' },
    { value: 'lowerLetter', label: 'a, b, c', testId: 'number-format-lower-letter' },
    { value: 'upperLetter', label: 'A, B, C', testId: 'number-format-upper-letter' },
    { value: 'hindiNumbers', label: '١, ٢, ٣', testId: 'number-format-hindi' },
    { value: 'arabicAlpha', label: 'أ, ب, ج', testId: 'number-format-arabic-alpha' },
    { value: 'arabicAbjad', label: 'أ, ب, ج (أبجد)', testId: 'number-format-arabic-abjad' },
  ];
  protected readonly columnOptions: SegmentOption<number>[] = [1, 2, 3].map((n) => ({ value: n, label: String(n), testId: 'columns-' + n }));
  protected readonly lineNumberOptions: DropdownOption<PageSetupValues['lineNumbers']>[] = [
    { value: 'none', label: this.t('WORD_EDITOR_LINE_NUMBERS_NONE'), testId: 'line-numbers-none' },
    { value: 'continuous', label: this.t('WORD_EDITOR_LINE_NUMBERS_CONTINUOUS'), testId: 'line-numbers-continuous' },
    { value: 'newPage', label: this.t('WORD_EDITOR_LINE_NUMBERS_PAGE'), testId: 'line-numbers-page' },
    { value: 'newSection', label: this.t('WORD_EDITOR_LINE_NUMBERS_SECTION'), testId: 'line-numbers-section' },
  ];

  protected readonly paper = computed(() => {
    const v = this.values();
    const hit = Object.entries(PAPER_CM).find(([, s]) => near(s.width, v.paperWidth) && near(s.height, v.paperHeight));
    return hit ? (hit[0] as PaperSize) : PaperSize.Custom;
  });
  protected readonly margins = computed(() => {
    const v = this.values();
    const hit = Object.entries(MARGINS_CM).find(([key, m]) => near(m[0], v.top) && near(m[1], v.bottom) && near(m[2], v.start) && near(m[3], v.end) && (key === MarginPreset.Mirrored) === v.mirror);
    return hit ? (hit[0] as MarginPreset) : MarginPreset.Custom;
  });
  protected readonly orientation = computed(() => (this.values().landscape ? PageOrientation.Landscape : PageOrientation.Portrait));
  /** Which physical side start and end are, for the labels. */
  protected readonly startLabel = computed(() => (this.values().mirror ? 'WORD_EDITOR_PAGE_MARGIN_INSIDE' : 'WORD_EDITOR_PAGE_MARGIN_START'));
  protected readonly endLabel = computed(() => (this.values().mirror ? 'WORD_EDITOR_PAGE_MARGIN_OUTSIDE' : 'WORD_EDITOR_PAGE_MARGIN_END'));
  protected readonly sides = computed(() => (this.request().rtl ? { start: 'WORD_EDITOR_SIDE_RIGHT', end: 'WORD_EDITOR_SIDE_LEFT' } as const : { start: 'WORD_EDITOR_SIDE_LEFT', end: 'WORD_EDITOR_SIDE_RIGHT' } as const));

  protected readonly error = computed(() => {
    const v = this.values();
    const [w, h] = v.landscape ? [v.paperHeight, v.paperWidth] : [v.paperWidth, v.paperHeight];
    if ([v.paperWidth, v.paperHeight].some((x) => !(x >= MIN_PAPER_CM && x <= MAX_PAPER_CM))) return 'WORD_EDITOR_PAGE_SETUP_ERR_PAPER' as const;
    if ([v.top, v.bottom, v.start, v.end, v.gutter].some((x) => !(x >= 0))) return 'WORD_EDITOR_PAGE_SETUP_ERR_MARGIN' as const;
    const gutterTop = v.gutterPosition === 'top' ? v.gutter : 0;
    const gutterSide = v.gutterPosition === 'side' ? v.gutter : 0;
    if (h - v.top - v.bottom - gutterTop < MIN_TEXT_CM || w - v.start - v.end - gutterSide < MIN_TEXT_CM) return 'WORD_EDITOR_PAGE_SETUP_ERR_TEXT' as const;
    return null;
  });
  protected readonly outside = computed(() =>
    this.error() ? 0 : this.setup.fieldsOutside(this.setup.geometry(this.values(), this.request().rtl), this.scope()),
  );

  protected setPaper(p: PaperSize): void {
    if (p === PaperSize.Custom) return;
    const s = PAPER_CM[p];
    this.values.update((v) => ({ ...v, paperWidth: s.width, paperHeight: s.height }));
  }

  protected setMargins(m: MarginPreset): void {
    if (m === MarginPreset.Custom) return;
    const [top, bottom, start, end] = MARGINS_CM[m];
    this.values.update((v) => ({ ...v, top, bottom, start, end, mirror: m === MarginPreset.Mirrored }));
  }

  protected setOrientation(o: PageOrientation): void {
    this.values.update((v) => ({ ...v, landscape: o === PageOrientation.Landscape }));
  }

  protected setNumber(field: PageSetupField, text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    this.values.update((v) => ({ ...v, [field]: Number.isFinite(n) ? n : NaN }));
  }

  protected setPageStart(text: string): void {
    const n = parseInt(text, 10);
    this.values.update((v) => ({ ...v, pageStart: Number.isFinite(n) && n >= 0 ? n : v.pageStart }));
  }

  protected setLineStep(text: string): void {
    const n = parseInt(text, 10);
    this.values.update((v) => ({ ...v, lineNumberStep: Number.isFinite(n) && n > 1 ? n : undefined }));
  }

  protected setLineStart(text: string): void {
    const n = parseInt(text, 10);
    this.values.update((v) => ({ ...v, lineNumberStart: Number.isFinite(n) && n > 1 ? n : undefined }));
  }

  protected setLayout<K extends 'columns' | 'pageFormat' | 'pageStart' | 'lineNumbers' | 'lineNumberStep' | 'border' | 'gutterPosition' | 'mirror' | 'vAlign'>(key: K, value: PageSetupValues[K]): void {
    this.values.update((v) => ({ ...v, [key]: value }));
  }

  /** The document's page colour (RRGGBB, '' for none); it applies to every page at once, as in Word. */
  protected readonly pageColor = signal(this.session.doc?.pageColor ?? '');

  protected setPageColor(value: string): void {
    this.commands.pageColor(value);
    this.pageColor.set(this.session.doc?.pageColor ?? '');
  }

  protected hex(value: string): string {
    return value.replace('#', '').toUpperCase();
  }

  protected apply(): void {
    if (this.error()) return;
    this.setup.apply(this.values(), this.scope(), this.request().rtl);
  }
}
