import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { ListGallery } from '../../../core/enums/styles.enum';
import { ListDialogRequest } from '../../../core/models/styles.models';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ListsService } from '../../../core/services/lists/lists.service';
import { LevelSpec, ListSpec, LEVELS } from '../../../engine/list-defs';
import { formatNumber } from '../../../engine/numbering';
import { TWIPS_PER_CM } from '../../../engine/page-setup';
import { BULLET_GLYPHS } from '../../../shared/constants/list-presets.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { EXTRA_GLYPHS, NUMBER_FORMATS } from './constants/list-dialog.constants';
import { LevelField } from './enums/level-field.enum';

const DEFAULT_FONT = '';
const BLACK = '000000';
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Word's Define New Bullet, Define New Number Format and Define New Multilevel List dialogs.
 * Each level has its format (Arabic ones included), text with %1..%9, start, restart rule, legal
 * numbering, linked style, alignment, indents, the text after the number, font and colour.
 */
@Component({
  selector: 'dc-wce-list-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, ColorField, Dialog, Dropdown, IconButton, Segmented, TextField, TranslatePipe],
  templateUrl: './list-dialog.component.html',
  styleUrl: './list-dialog.component.scss',
})
export class ListDialog {
  readonly request = input.required<ListDialogRequest>();
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly lists = inject(ListsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  protected readonly Field = LevelField;
  protected readonly Gallery = ListGallery;
  protected readonly glyphs = [...BULLET_GLYPHS, ...EXTRA_GLYPHS];

  protected readonly spec = linkedSignal<ListSpec>(() => structuredClone(this.request().spec));
  /** The level being edited; single-level lists edit the first and copy it down. */
  protected readonly index = signal(0);
  protected readonly multi = computed(() => this.request().gallery === ListGallery.Multi);
  protected readonly level = computed(() => this.spec().levels[this.index()]);
  protected readonly heading = computed(() =>
    this.t(this.request().gallery === ListGallery.Bullet ? 'WORD_EDITOR_LIST_DEFINE_BULLET' : this.request().gallery === ListGallery.Number ? 'WORD_EDITOR_LIST_DEFINE_NUMBER' : 'WORD_EDITOR_LIST_DEFINE_MULTI').replace('…', ''),
  );

  protected readonly levelOptions: SegmentOption<number>[] = Array.from({ length: LEVELS }, (_, i) => ({ value: i, label: String(i + 1), testId: `list-level-${i + 1}` }));
  protected readonly formatOptions: DropdownOption[] = NUMBER_FORMATS.map((f) => ({
    value: f, label: f === 'none' ? this.t('WORD_EDITOR_STYLE_NONE') : [1, 2, 3].map((n) => formatNumber(n, f)).join('، '), testId: `list-format-${f}`,
  }));
  protected readonly alignOptions: SegmentOption<string>[] = [
    { value: 'left', label: this.t('WORD_EDITOR_ALIGN_START'), testId: 'list-align-start' },
    { value: 'center', label: this.t('WORD_EDITOR_ALIGN_CENTER'), testId: 'list-align-center' },
    { value: 'right', label: this.t('WORD_EDITOR_ALIGN_END'), testId: 'list-align-end' },
  ];
  protected readonly suffixOptions: DropdownOption[] = [
    { value: 'tab', label: this.t('WORD_EDITOR_LIST_SUFFIX_TAB') }, { value: 'space', label: this.t('WORD_EDITOR_LIST_SUFFIX_SPACE') }, { value: 'nothing', label: this.t('WORD_EDITOR_LIST_SUFFIX_NOTHING') },
  ];
  protected readonly restartOptions = computed<DropdownOption<number>[]>(() => [
    { value: -1, label: this.t('WORD_EDITOR_LIST_RESTART_DEFAULT') },
    { value: 0, label: this.t('WORD_EDITOR_LIST_NEVER') },
    ...Array.from({ length: this.index() }, (_, i) => ({ value: i + 1, label: this.t('WORD_EDITOR_LEVEL_N', { n: i + 1 }) })),
  ]);
  protected readonly includeOptions = computed<DropdownOption<number>[]>(() =>
    Array.from({ length: this.index() }, (_, i) => ({ value: i + 1, label: this.t('WORD_EDITOR_LEVEL_N', { n: i + 1 }), testId: `list-include-${i + 1}` })),
  );
  protected readonly styleOptions = computed<DropdownOption[]>(() => {
    const own = this.session.doc?.styles.paragraphStyles().map((s) => ({ value: s.id, label: s.name })) ?? [];
    const headings = Array.from({ length: LEVELS }, (_, i) => `Heading${i + 1}`)
      .filter((id) => !own.some((o) => o.value === id))
      .map((id) => ({ value: id, label: `heading ${id.slice(7)}` }));
    return [{ value: '', label: this.t('WORD_EDITOR_STYLE_NONE') }, ...own, ...headings];
  });
  protected readonly fontOptions = computed<DropdownOption[]>(() => [{ value: DEFAULT_FONT, label: this.t('WORD_EDITOR_LIST_FONT_DEFAULT') }, ...this.session.fontOptions()]);

  /** Indents shown in centimetres: where the number sits and where the text starts. */
  protected readonly shown = computed(() => {
    const l = this.level();
    return { at: round((l.indent - l.hanging) / TWIPS_PER_CM), indent: round(l.indent / TWIPS_PER_CM) };
  });

  /** Three items of every level (or of the list), numbered as the definition would number them. */
  protected readonly preview = computed(() => {
    const s = this.spec();
    const count = this.multi() ? Math.min(LEVELS, Math.max(3, this.index() + 1)) : 3;
    return Array.from({ length: count }, (_, i) => {
      const ilvl = this.multi() ? i : 0;
      const l = s.levels[ilvl];
      const n = this.multi() ? l.start : l.start + i;
      const label = l.format === 'bullet' ? l.text : l.text.replace(/%(\d)/g, (_, d) => {
        const k = +d - 1;
        const src = s.levels[k];
        return formatNumber(k === ilvl ? n : (src?.start ?? 1), l.legal ? 'decimal' : (src?.format ?? 'decimal'));
      });
      return { label, indent: (l.indent - l.hanging) / 15, color: l.color ? '#' + l.color : null, font: l.font, bold: l.bold };
    });
  });

  protected update(patch: Partial<LevelSpec>): void {
    const i = this.index();
    this.spec.update((s) => ({ ...s, levels: s.levels.map((l, k) => (k === i ? { ...l, ...patch } : l)) }));
  }

  protected setFormat(format: string): void {
    const l = this.level();
    // Switching away from a bullet gives the level a number text again.
    this.update(l.format === 'bullet' ? { format, text: `%${this.index() + 1}.` } : { format });
  }

  protected include(n: number): void {
    this.update({ text: this.level().text + `%${n}.` });
  }

  protected setNumber(field: LevelField, text: string): void {
    const n = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(n)) return;
    const l = this.level();
    const twips = Math.max(0, Math.round(n * TWIPS_PER_CM));
    if (field === LevelField.Start) this.update({ start: Math.max(0, Math.round(n)) });
    else if (field === LevelField.At) this.update({ hanging: Math.max(0, l.indent - twips) });
    else this.update({ indent: twips, hanging: Math.max(0, twips - (l.indent - l.hanging)) });
  }

  protected color(hex: string): string {
    return hex.replace('#', '').toUpperCase();
  }

  protected setColor(on: boolean): void {
    this.update({ color: on ? BLACK : null });
  }

  /** A single-level list copies its first level down: the same bullet, or the number of each level. */
  private finished(): ListSpec {
    const s = this.spec();
    if (this.multi()) return { ...s, multi: true };
    const first = s.levels[0];
    const step = first.indent;
    return {
      multi: false,
      levels: s.levels.map((_, i) => ({
        ...first, indent: step * (i + 1), text: first.format === 'bullet' ? first.text : first.text.replace(/%1/g, `%${i + 1}`), style: null, restart: null,
      })),
    };
  }

  protected save(): void {
    void this.lists.apply(this.request().gallery, this.finished());
    this.lists.closeDialog();
  }
}
