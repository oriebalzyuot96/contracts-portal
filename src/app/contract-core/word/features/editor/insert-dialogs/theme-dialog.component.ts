import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DesignStoreService } from '../../../core/services/design/design-store.service';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { COLOR_SCHEMES, DOC_THEMES, FONT_SCHEMES, THEME_SLOTS, readTheme } from '../../../engine/doc-theme';
import type { ColorScheme, DocTheme, FontScheme, ThemeSlot } from '../../../engine/doc-theme';
import { Button } from '../../../shared/ui/button/button.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { FONT_PARTS, THEME_SAMPLE, THEME_TABS } from './constants/theme-dialog.constants';
import type { FontPart, ThemeTab } from './models/theme-dialog.model';
import { THEME_NAME_KEYS, THEME_SLOT_KEYS } from '../../../shared/constants/theme-keys.constants';

const SWATCHES = ['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'] as const;
const accents = (s: ColorScheme) => SWATCHES.map(k => s.colors[k]);

/**
 * Document theme: a gallery of whole themes, the colour schemes and the font schemes, with a
 * sample of the choice. Colour and font schemes can be made here and are kept in this browser.
 * The theme colours and theme fonts of the text, styles and shapes follow; colours and fonts
 * chosen directly stay as they are.
 */
@Component({
  selector: 'dc-wce-theme-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, ColorField, Dialog, Dropdown, IconButton, Segmented, TextField, TranslatePipe],
  templateUrl: './theme-dialog.component.html',
  styleUrl: './theme-dialog.component.scss',
})
export class ThemeDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly store = inject(DesignStoreService);
  private readonly i18n = inject(I18nService);

  private readonly current = readTheme(this.session.doc?.themeDocument ?? null);
  protected readonly sample = THEME_SAMPLE;
  protected readonly slots = THEME_SLOTS.map(slot => ({ slot, key: THEME_SLOT_KEYS[slot.toUpperCase()] }));
  protected readonly fontParts = FONT_PARTS;
  protected readonly fonts = this.session.fontOptions;
  protected readonly tabs: SegmentOption<ThemeTab>[] = THEME_TABS.map(t => ({ value: t.tab, label: this.i18n.t(t.key), testId: 'theme-tab-' + t.tab }));
  protected readonly tab = signal<ThemeTab>('themes');
  protected readonly themes = DOC_THEMES.map(t => ({ theme: t, key: THEME_NAME_KEYS[t.name.toUpperCase()], accents: accents(t.colors) }));
  protected readonly colorSchemes = computed(() =>
    [...COLOR_SCHEMES.map(scheme => ({ scheme, mine: false })), ...this.store.colorSchemes().map(scheme => ({ scheme, mine: true }))].map(c => ({ ...c, accents: accents(c.scheme) }))
  );
  protected readonly fontSchemes = computed(() => [...FONT_SCHEMES.map(scheme => ({ scheme, mine: false })), ...this.store.fontSchemes().map(scheme => ({ scheme, mine: true }))]);

  protected readonly theme = signal<string | null>(DOC_THEMES.find(t => t.name === this.current.name && t.colors.name === this.current.colors.name)?.name ?? null);
  protected readonly color = signal<ColorScheme>(this.current.colors);
  protected readonly font = signal<FontScheme>(this.current.fonts);
  protected readonly changed = signal(false);
  /** The scheme being made, while its editor is open. */
  protected readonly colorDraft = signal<ColorScheme | null>(null);
  protected readonly fontDraft = signal<FontScheme | null>(null);

  protected chooseTheme(theme: DocTheme): void {
    this.theme.set(theme.name);
    this.color.set(theme.colors);
    this.font.set(theme.fonts);
    this.changed.set(true);
  }

  protected chooseColor(scheme: ColorScheme): void {
    this.color.set(scheme);
    this.theme.set(null);
    this.changed.set(true);
  }

  protected chooseFont(scheme: FontScheme): void {
    this.font.set(scheme);
    this.theme.set(null);
    this.changed.set(true);
  }

  protected customizeColors(): void {
    this.colorDraft.set({ name: this.freeName(this.colorSchemes().map(c => c.scheme.name)), colors: { ...this.color().colors } });
  }

  protected customizeFonts(): void {
    this.fontDraft.set({ ...this.font(), name: this.freeName(this.fontSchemes().map(f => f.scheme.name)) });
  }

  protected setSlot(slot: ThemeSlot, hex: string): void {
    this.colorDraft.update(d => d && { ...d, colors: { ...d.colors, [slot]: hex.toUpperCase() } });
  }

  protected setFontPart(part: FontPart, face: string): void {
    this.fontDraft.update(d => d && { ...d, [part]: face });
  }

  protected nameColors(name: string): void {
    this.colorDraft.update(d => d && { ...d, name });
  }

  protected nameFonts(name: string): void {
    this.fontDraft.update(d => d && { ...d, name });
  }

  protected saveColors(): void {
    const draft = this.colorDraft();
    if (!draft || !this.validName(draft.name, COLOR_SCHEMES)) return;
    const scheme = { ...draft, name: draft.name.trim() };
    this.store.saveColors(scheme);
    this.colorDraft.set(null);
    this.chooseColor(scheme);
  }

  protected saveFonts(): void {
    const draft = this.fontDraft();
    if (!draft || !this.validName(draft.name, FONT_SCHEMES)) return;
    const scheme = { ...draft, name: draft.name.trim() };
    this.store.saveFonts(scheme);
    this.fontDraft.set(null);
    this.chooseFont(scheme);
  }

  protected removeColors(name: string): void {
    this.store.removeColors(name);
  }

  protected removeFonts(name: string): void {
    this.store.removeFonts(name);
  }

  /** A name the user may save under: not empty and not one of the built-in schemes, which stay as they are. */
  protected validName(name: string, builtIn: readonly { name: string }[]): boolean {
    const clean = name.trim();
    return clean.length > 0 && !builtIn.some(s => s.name.toLowerCase() === clean.toLowerCase());
  }

  protected readonly colorNameOk = computed(() => this.validName(this.colorDraft()?.name ?? '', COLOR_SCHEMES));
  protected readonly fontNameOk = computed(() => this.validName(this.fontDraft()?.name ?? '', FONT_SCHEMES));
  /** What the sample shows: the scheme being made while its editor is open, otherwise the choice. */
  protected readonly shownColors = computed(() => (this.tab() === 'colors' ? this.colorDraft() : null) ?? this.color());
  protected readonly shownFonts = computed(() => (this.tab() === 'fonts' ? this.fontDraft() : null) ?? this.font());

  protected readonly shownAccents = computed(() => accents(this.shownColors()));

  private freeName(taken: string[]): string {
    const base = this.i18n.t('WORD_EDITOR_THEME_CUSTOM_NAME');
    for (let n = 1; ; n++) {
      const name = `${base} ${n}`;
      if (!taken.includes(name)) return name;
    }
  }

  protected apply(): void {
    this.commands.applyTheme({ colors: this.color(), fonts: this.font(), name: this.theme() ?? undefined });
    this.closed.emit();
  }
}
