import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { BreakChoice, ColumnsChoice, LineNumbersChoice, PagePosition } from '../../../../core/enums/layout-tools.enum';
import { MarginPreset, PageOrientation, PaperSize } from '../../../../core/enums/page-setup.enum';
import { TranslationKey } from '../../../../core/i18n/translation-key';
import { EditorSessionService } from '../../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../../core/services/i18n/i18n.service';
import { LayoutToolsService } from '../../../../core/services/layout-tools/layout-tools.service';
import { AlignMode } from '../../../../engine/object-align';
import { Dropdown } from '../../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../../shared/ui/dropdown/dropdown.types';
import { IconButton } from '../../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../../shared/ui/text-field/text-field.component';

const MARGIN_TOGGLE = 'margin';

/**
 * The toolbar's Layout group: Word's Margins, Orientation, Size, Columns, Breaks and Line Numbers
 * galleries for the section at the caret, the switch for the indent and spacing boxes, and, while
 * an object is selected, its Position, Align and rotation.
 */
@Component({
  selector: 'dc-wce-toolbar-layout-tools',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Dropdown, IconButton, TextField],
  templateUrl: './toolbar-layout-tools.component.html',
  styleUrls: ['../toolbar-controls.scss', './toolbar-layout-tools.component.scss'],
})
export class ToolbarLayoutTools {
  protected readonly layout = inject(LayoutToolsService);
  protected readonly session = inject(EditorSessionService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  protected readonly state = this.layout.state;
  protected readonly lineNumbersValue = computed(() => this.state().lineNumbers as LineNumbersChoice);

  private list<T extends string>(prefix: string, items: [T, TranslationKey][]): DropdownOption<T>[] {
    return items.map(([value, key]) => ({ value, label: this.t(key), testId: `${prefix}-${value}` }));
  }

  protected readonly marginOptions = this.list<MarginPreset>('layout-margins', [
    [MarginPreset.Normal, 'WORD_EDITOR_PAGE_MARGINS_NORMAL'],
    [MarginPreset.Narrow, 'WORD_EDITOR_PAGE_MARGINS_NARROW'],
    [MarginPreset.Moderate, 'WORD_EDITOR_PAGE_MARGINS_MODERATE'],
    [MarginPreset.Wide, 'WORD_EDITOR_PAGE_MARGINS_WIDE'],
    [MarginPreset.Mirrored, 'WORD_EDITOR_PAGE_MARGINS_MIRRORED'],
    [MarginPreset.Custom, 'WORD_EDITOR_LAYOUT_MARGINS_CUSTOM'],
  ]);
  protected readonly orientationOptions = this.list<PageOrientation>('layout-orientation', [
    [PageOrientation.Portrait, 'WORD_EDITOR_PAGE_PORTRAIT'],
    [PageOrientation.Landscape, 'WORD_EDITOR_PAGE_LANDSCAPE'],
  ]);
  protected readonly sizeOptions: DropdownOption<PaperSize>[] = [
    { value: PaperSize.A4, label: 'A4 (21 × 29.7 cm)' },
    { value: PaperSize.A3, label: 'A3 (29.7 × 42 cm)' },
    { value: PaperSize.A5, label: 'A5 (14.8 × 21 cm)' },
    { value: PaperSize.B4, label: 'B4 (25 × 35.3 cm)' },
    { value: PaperSize.B5, label: 'B5 (17.6 × 25 cm)' },
    { value: PaperSize.Letter, label: 'Letter (21.59 × 27.94 cm)' },
    { value: PaperSize.Legal, label: 'Legal (21.59 × 35.56 cm)' },
    { value: PaperSize.Tabloid, label: 'Tabloid (27.94 × 43.18 cm)' },
    { value: PaperSize.Executive, label: 'Executive (18.42 × 26.67 cm)' },
    { value: PaperSize.Custom, label: this.t('WORD_EDITOR_LAYOUT_SIZE_MORE') },
  ].map((o) => ({ ...o, testId: `layout-size-${o.value}` }));
  protected readonly columnOptions = computed(() =>
    this.list<ColumnsChoice>('layout-columns', [
      [ColumnsChoice.One, 'WORD_EDITOR_LAYOUT_COLUMNS_ONE'],
      [ColumnsChoice.Two, 'WORD_EDITOR_LAYOUT_COLUMNS_TWO'],
      [ColumnsChoice.Three, 'WORD_EDITOR_LAYOUT_COLUMNS_THREE'],
      [ColumnsChoice.Left, 'WORD_EDITOR_LAYOUT_COLUMNS_LEFT'],
      [ColumnsChoice.Right, 'WORD_EDITOR_LAYOUT_COLUMNS_RIGHT'],
      [ColumnsChoice.Line, this.state().columnLine ? 'WORD_EDITOR_LAYOUT_COLUMNS_LINE_OFF' : 'WORD_EDITOR_LAYOUT_COLUMNS_LINE_ON'],
      [ColumnsChoice.More, 'WORD_EDITOR_LAYOUT_COLUMNS_MORE'],
    ]),
  );
  protected readonly breakOptions: DropdownOption<BreakChoice>[] = this.list<BreakChoice>('layout-break', [
    [BreakChoice.Page, 'WORD_EDITOR_LAYOUT_BREAK_PAGE'],
    [BreakChoice.Column, 'WORD_EDITOR_COLUMN_BREAK'],
    [BreakChoice.TextWrapping, 'WORD_EDITOR_LAYOUT_BREAK_WRAP'],
    [BreakChoice.SectionNext, 'WORD_EDITOR_SECTION_NEXT_OPTION'],
    [BreakChoice.SectionContinuous, 'WORD_EDITOR_SECTION_CONTINUOUS_OPTION'],
    [BreakChoice.SectionEven, 'WORD_EDITOR_SECTION_EVEN_OPTION'],
    [BreakChoice.SectionOdd, 'WORD_EDITOR_SECTION_ODD_OPTION'],
  ]).map((o) => (o.value === BreakChoice.Page ? { ...o, shortcut: 'Ctrl+Enter' } : o.value === BreakChoice.Column ? { ...o, shortcut: 'Ctrl+Shift+Enter' } : o));
  protected readonly lineNumberOptions = computed(() =>
    this.list<LineNumbersChoice>('layout-line-numbers', [
      [LineNumbersChoice.None, 'WORD_EDITOR_LINE_NUMBERS_NONE'],
      [LineNumbersChoice.Continuous, 'WORD_EDITOR_LINE_NUMBERS_CONTINUOUS'],
      [LineNumbersChoice.Page, 'WORD_EDITOR_LINE_NUMBERS_PAGE'],
      [LineNumbersChoice.Section, 'WORD_EDITOR_LINE_NUMBERS_SECTION'],
      [LineNumbersChoice.Suppress, this.state().suppressed ? 'WORD_EDITOR_LAYOUT_LINE_NUMBERS_RESUME' : 'WORD_EDITOR_LAYOUT_LINE_NUMBERS_SUPPRESS'],
      [LineNumbersChoice.Options, 'WORD_EDITOR_LAYOUT_LINE_NUMBERS_OPTIONS'],
    ]),
  );
  protected readonly positionOptions = this.list<PagePosition>('layout-position', [
    [PagePosition.TopLeft, 'WORD_EDITOR_LAYOUT_POSITION_TOP_LEFT'],
    [PagePosition.TopCenter, 'WORD_EDITOR_LAYOUT_POSITION_TOP_CENTER'],
    [PagePosition.TopRight, 'WORD_EDITOR_LAYOUT_POSITION_TOP_RIGHT'],
    [PagePosition.MiddleLeft, 'WORD_EDITOR_LAYOUT_POSITION_MIDDLE_LEFT'],
    [PagePosition.MiddleCenter, 'WORD_EDITOR_LAYOUT_POSITION_MIDDLE_CENTER'],
    [PagePosition.MiddleRight, 'WORD_EDITOR_LAYOUT_POSITION_MIDDLE_RIGHT'],
    [PagePosition.BottomLeft, 'WORD_EDITOR_LAYOUT_POSITION_BOTTOM_LEFT'],
    [PagePosition.BottomCenter, 'WORD_EDITOR_LAYOUT_POSITION_BOTTOM_CENTER'],
    [PagePosition.BottomRight, 'WORD_EDITOR_LAYOUT_POSITION_BOTTOM_RIGHT'],
  ]);
  /** Align's last item switches what a single object is aligned to: the page or its margins. */
  protected readonly alignOptions = computed(() =>
    this.list<AlignMode | typeof MARGIN_TOGGLE>('layout-align', [
      [AlignMode.Left, 'WORD_EDITOR_ALIGN_LEFT'],
      [AlignMode.Center, 'WORD_EDITOR_ALIGN_CENTER'],
      [AlignMode.Right, 'WORD_EDITOR_ALIGN_RIGHT'],
      [AlignMode.Top, 'WORD_EDITOR_ALIGN_TOP'],
      [AlignMode.Middle, 'WORD_EDITOR_ALIGN_MIDDLE'],
      [AlignMode.Bottom, 'WORD_EDITOR_ALIGN_BOTTOM'],
      [MARGIN_TOGGLE, this.layout.alignToMargin() ? 'WORD_EDITOR_LAYOUT_ALIGN_TO_PAGE' : 'WORD_EDITOR_LAYOUT_ALIGN_TO_MARGIN'],
    ]),
  );
  protected readonly none = '' as never;
  /** The rotation box follows the selected object as it is turned. */
  protected readonly rotation = computed(() => {
    this.session.caretTick();
    this.session.fieldTick();
    return Math.round(this.layout.rotation());
  });

  protected pickAlign(value: AlignMode | typeof MARGIN_TOGGLE): void {
    if (value === MARGIN_TOGGLE) this.layout.alignToMargin.update((on) => !on);
    else void this.layout.align(value);
  }
}
