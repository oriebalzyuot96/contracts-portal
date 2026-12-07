import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import type { Paragraph } from '../../../engine/model';
import {
  DEFAULT_SPACE,
  MAX_BORDER_SPACE,
  PAGE_BORDER_SIDES,
  PAGE_BORDER_STYLES,
  PAGE_BORDER_WIDTHS,
  readPageBorders,
  withPageBorders,
} from '../../../engine/page-borders';
import type { PageBorderDisplay, PageBorderLine, PageBorderOffset, PageBorders, PageBorderSide } from '../../../engine/page-borders';
import { child } from '../../../engine/xml';
import { Button } from '../../../shared/ui/button/button.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import {
  PAGE_BORDER_APPLY_KEYS,
  PAGE_BORDER_FROM_KEYS,
  PAGE_BORDER_MARGIN_KEYS,
  PAGE_BORDER_SETTING_KEYS,
  PAGE_BORDER_SIDE_KEYS,
  PAGE_BORDER_STYLE_KEYS,
} from './constants/page-borders.constants';
import { inkOf, lineBands, sideCss } from './page-borders-dialog.util';
import type { BorderScope, BorderSetting, Sides } from './types/page-borders.types';

const DISPLAY_OF: Record<BorderScope, PageBorderDisplay> = { document: 'allPages', section: 'allPages', first: 'firstPage', notFirst: 'notFirstPage' };
const SETTINGS: readonly BorderSetting[] = ['none', 'box', 'shadow', 'custom'];
const SCOPES: readonly BorderScope[] = ['document', 'section', 'first', 'notFirst'];
const DEFAULT_LINE: PageBorderLine = { val: 'single', sz: 4, space: DEFAULT_SPACE.page, color: 'auto' };
const sameLine = (a: PageBorderLine, b: PageBorderLine) => a.val === b.val && a.sz === b.sz && a.color === b.color;

/**
 * Design > Page Borders: None, Box, Shadow or a Custom set of sides, each side's line style, width
 * and colour, which pages of which sections show it and how far it sits from the page edge or the
 * text, previewed on a page and written to w:pgBorders in one undo step.
 */
@Component({
  selector: 'dc-wce-page-borders-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, ColorField, Dialog, Dropdown, Segmented, TextField, TranslatePipe],
  templateUrl: './page-borders-dialog.component.html',
  styleUrls: ['./design-dialogs.scss', './page-borders-dialog.component.scss'],
})
export class PageBordersDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly i18n = inject(I18nService);
  private readonly source: Paragraph | null = this.session.editor ? this.session.editor.sectionSource(this.session.editor.sel.focus.pid) : null;
  private readonly start = readPageBorders(this.source ? child(this.source.pPr, 'sectPr') : (this.session.doc?.finalSectPr ?? null));
  private readonly firstLine = this.start ? PAGE_BORDER_SIDES.map(s => this.start!.sides[s]).find(Boolean) : undefined;

  protected readonly sidesList = PAGE_BORDER_SIDES;
  protected readonly marginKeys = PAGE_BORDER_MARGIN_KEYS;
  protected readonly sideKeys = PAGE_BORDER_SIDE_KEYS;
  protected readonly maxSpace = MAX_BORDER_SPACE;
  protected readonly settingOptions: SegmentOption<BorderSetting>[] = SETTINGS.map(s => ({
    value: s,
    label: this.i18n.t(PAGE_BORDER_SETTING_KEYS[s]),
    testId: 'page-borders-setting-' + s,
  }));
  protected readonly scopeOptions: DropdownOption<BorderScope>[] = SCOPES.map(s => ({
    value: s,
    label: this.i18n.t(PAGE_BORDER_APPLY_KEYS[s]),
    testId: 'page-borders-apply-' + s,
  }));
  protected readonly widthOptions: DropdownOption<number>[] = PAGE_BORDER_WIDTHS.map(w => ({
    value: w,
    label: this.i18n.t('WORD_EDITOR_PAGE_BORDERS_WIDTH_PT', { n: w / 8 }),
    testId: 'page-borders-width-' + w,
  }));
  protected readonly offsetOptions: SegmentOption<PageBorderOffset>[] = (['page', 'text'] as const).map(o => ({
    value: o,
    label: this.i18n.t(PAGE_BORDER_FROM_KEYS[o]),
    testId: 'page-borders-from-' + o,
  }));

  protected readonly setting = signal<BorderSetting>(this.initialSetting());
  protected readonly sides = signal<Sides>({ ...(this.start?.sides ?? {}) });
  protected readonly style = signal(this.firstLine?.val ?? DEFAULT_LINE.val);
  protected readonly width = signal(this.firstLine?.sz ?? DEFAULT_LINE.sz);
  protected readonly color = signal(this.firstLine?.color ?? DEFAULT_LINE.color);
  protected readonly scope = signal<BorderScope>(this.start?.display === 'firstPage' ? 'first' : this.start?.display === 'notFirstPage' ? 'notFirst' : 'document');
  protected readonly offsetFrom = signal<PageBorderOffset>(this.start?.offsetFrom ?? 'page');
  protected readonly margins = signal<Record<PageBorderSide, number>>(this.initialMargins());

  protected readonly line = computed<PageBorderLine>(() => ({ val: this.style(), sz: this.width(), space: 0, color: this.color() }));
  protected readonly styles = computed(() => {
    const { sz, color } = this.line();
    return PAGE_BORDER_STYLES.map(val => ({ val, nameKey: PAGE_BORDER_STYLE_KEYS[val], bands: lineBands({ val, sz: Math.max(sz, 6), color }) }));
  });
  protected readonly colorValue = computed(() => (this.color() === 'auto' ? '' : '#' + this.color()));
  /** The preview box's border, padding and shadow, drawn as the page draws them. */
  protected readonly preview = computed(() => {
    const s = this.sides();
    const fromText = this.offsetFrom() === 'text';
    const m = this.margins();
    const at = (side: PageBorderSide) => `${Math.round((fromText ? 16 - m[side] / 4 : m[side] / 4) * 10) / 10}%`;
    const shadowLine = s.right ?? s.bottom;
    return {
      top: sideCss(s.top), left: sideCss(s.left), bottom: sideCss(s.bottom), right: sideCss(s.right),
      inset: { top: at('top'), left: at('left'), bottom: at('bottom'), right: at('right') },
      shadow: this.setting() === 'shadow' && shadowLine ? `4px 4px 0 0 ${inkOf(shadowLine.color)}` : 'none',
    };
  });

  private initialSetting(): BorderSetting {
    const b = this.start;
    if (!b) return 'none';
    const lines = PAGE_BORDER_SIDES.map(s => b.sides[s]);
    const all = lines.every((l): l is PageBorderLine => !!l) && lines.every(l => sameLine(l!, lines[0]!));
    return all ? (b.shadow ? 'shadow' : 'box') : 'custom';
  }

  private initialMargins(): Record<PageBorderSide, number> {
    const fallback = DEFAULT_SPACE[this.start?.offsetFrom ?? 'page'];
    const m = {} as Record<PageBorderSide, number>;
    for (const side of PAGE_BORDER_SIDES) m[side] = this.start?.sides[side]?.space ?? fallback;
    return m;
  }

  private everySide(line: PageBorderLine): Sides {
    return Object.fromEntries(PAGE_BORDER_SIDES.map(s => [s, { ...line }])) as Sides;
  }

  protected chooseSetting(s: BorderSetting): void {
    this.setting.set(s);
    if (s === 'none') this.sides.set({});
    else if (s !== 'custom') this.sides.set(this.everySide(this.line()));
    else if (!Object.keys(this.sides()).length) this.sides.set(this.everySide(this.line()));
  }

  /** Box and Shadow take a new line on every side; Custom keeps the sides and gives the new line to sides clicked next. */
  private restyle(): void {
    if (this.setting() === 'box' || this.setting() === 'shadow') this.sides.set(this.everySide(this.line()));
    else if (this.setting() === 'none') this.chooseSetting('box');
  }

  protected chooseStyle(val: string): void {
    this.style.set(val);
    this.restyle();
  }

  protected chooseWidth(sz: number): void {
    this.width.set(sz);
    this.restyle();
  }

  protected chooseColor(value: string): void {
    this.color.set(value ? value.replace('#', '').toUpperCase() : 'auto');
    this.restyle();
  }

  /** Clicking a side of the preview turns it on with the current line, gives it that line, or turns it off, as Word does. */
  protected toggleSide(side: PageBorderSide): void {
    const now = this.sides()[side];
    const next = { ...this.sides() };
    if (now && sameLine(now, this.line())) delete next[side];
    else next[side] = { ...this.line() };
    this.sides.set(next);
    this.setting.set(Object.keys(next).length ? 'custom' : 'none');
  }

  protected chooseOffset(o: PageBorderOffset): void {
    if (o === this.offsetFrom()) return;
    this.offsetFrom.set(o);
    const space = DEFAULT_SPACE[o];
    this.margins.set({ top: space, left: space, bottom: space, right: space });
  }

  protected setMargin(side: PageBorderSide, text: string): void {
    const n = parseInt(text, 10);
    if (!Number.isFinite(n)) return;
    this.margins.set({ ...this.margins(), [side]: Math.max(0, Math.min(MAX_BORDER_SPACE, n)) });
  }

  /** The borders the dialog describes, each side at its own distance; null for None. */
  protected borders(): PageBorders | null {
    const s = this.sides();
    if (this.setting() === 'none' || !Object.keys(s).length) return null;
    const m = this.margins();
    const sides: Sides = {};
    for (const side of PAGE_BORDER_SIDES) if (s[side]) sides[side] = { ...s[side]!, space: m[side] };
    return { sides, shadow: this.setting() === 'shadow', offsetFrom: this.offsetFrom(), display: DISPLAY_OF[this.scope()] };
  }

  protected apply(): void {
    const ed = this.session.editor;
    if (!ed) return;
    const b = this.borders();
    const targets = this.scope() === 'document' ? ed.sectionSources() : [this.source];
    this.session.run(e => e.updateSections(targets, sect => withPageBorders(sect, b)));
    this.closed.emit();
  }
}
