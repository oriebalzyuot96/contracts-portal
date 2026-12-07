import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { AccentPalette, Contrast, MotionPreference, TextSize, UiTheme } from '../../../core/enums/display.enum';
import { Cue, SoundVolume } from '../../../core/enums/cue.enum';
import { ThemePreference } from '../../../core/enums/theme.enum';
import { DisplaySettings } from '../../../core/models/display.models';
import { DisplayService } from '../../../core/services/display/display.service';
import { EditorFeaturesService } from '../../../core/services/editor-features/editor-features.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { SoundService } from '../../../core/services/sound/sound.service';
import { ThemeService } from '../../../core/services/theme/theme.service';
import { ViewportService } from '../../../core/services/viewport/viewport.service';
import { setThemeOrigin } from '../../../core/utils/theme-transition.util';
import { BottomSheet } from '../../../shared/ui/bottom-sheet/bottom-sheet.component';
import { Button } from '../../../shared/ui/button/button.component';
import { ColorField } from '../../../shared/ui/color-field/color-field.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import { SideDrawer } from '../../../shared/ui/side-drawer/side-drawer.component';
import { SwatchGroup } from '../../../shared/ui/swatch-group/swatch-group.component';
import { SwatchOption } from '../../../shared/ui/swatch-group/swatch-group.types';
import { Switch } from '../../../shared/ui/switch/switch.component';
import { ACCENT_CHOICES, CONTRAST_CHOICES, MOTION_CHOICES, TEXT_SIZE_CHOICES, THEME_CHOICES, UI_THEME_CHOICES, VOLUME_CHOICES } from './constants/display-panel.constants';
import { PanelChoice } from './models/display-panel.model';

/**
 * Display and accessibility for the editor: theme, accent colour, interface text size and spacing,
 * contrast, motion and sound. A drawer at the end edge on desktop, a bottom sheet on phones. Every
 * choice applies at once to the editor (not the host page) and is saved. The host owns the language.
 */
@Component({
  selector: 'dc-wce-display-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, ColorField, Icon, IconButton, NgTemplateOutlet, Segmented, SideDrawer, SwatchGroup, Switch, TranslatePipe],
  templateUrl: './display-panel.component.html',
  styleUrl: './display-panel.component.scss',
})
export class DisplayPanel {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly i18n = inject(I18nService);
  protected readonly display = inject(DisplayService);
  protected readonly features = inject(EditorFeaturesService);
  protected readonly theme = inject(ThemeService);
  protected readonly sound = inject(SoundService);
  protected readonly phone = inject(ViewportService).phone;
  readonly closed = output<void>();

  protected readonly themes = this.options(THEME_CHOICES, 'theme-opt');
  protected readonly uiThemes = this.options(UI_THEME_CHOICES, 'ui-theme');
  protected readonly sizes = this.options(TEXT_SIZE_CHOICES, 'text-size');
  protected readonly contrasts = this.options(CONTRAST_CHOICES, 'contrast');
  protected readonly motions = this.options(MOTION_CHOICES, 'motion');
  protected readonly volumes = computed(() => this.options(VOLUME_CHOICES, 'volume').map((o) => ({ ...o, disabled: !this.sound.enabled() })));
  protected readonly accents = computed<SwatchOption<AccentPalette>[]>(() => [
    ...ACCENT_CHOICES.map((c) => ({ value: c.value, label: this.i18n.t(c.label), color: `var(--wce-palette-${c.value})`, testId: `accent-${c.value}` })),
    { value: AccentPalette.Custom, label: this.i18n.t('WORD_EDITOR_ACCENT_CUSTOM'), color: this.display.customAccent(), testId: `accent-${AccentPalette.Custom}` },
  ]);

  /** The reveal opens from the chosen option, whether it was clicked or reached with the keyboard. */
  protected setTheme(pref: ThemePreference) {
    const root = this.host.nativeElement.closest<HTMLElement>('.wce-root');
    const option = root?.querySelector(`[data-testid="theme-opt-${pref}"]`);
    if (root && option) setThemeOrigin(root, option);
    this.theme.setPreference(pref);
    this.sound.play(Cue.Tick);
  }

  protected setUiTheme(theme: UiTheme) {
    this.display.setUiTheme(theme);
    this.sound.play(Cue.Tick);
  }

  protected setAccent(accent: AccentPalette) {
    this.display.setAccent(accent);
    this.sound.play(Cue.Tick);
  }

  protected setCustom(colour: string) {
    this.display.setCustomAccent(colour);
    this.sound.play(Cue.Tick);
  }

  protected set<K extends keyof DisplaySettings>(key: K, value: DisplaySettings[K]) {
    this.display.set(key, value);
    this.sound.play(Cue.Tick);
  }

  protected setTextSize(v: TextSize) {
    this.set('textSize', v);
  }

  protected setContrast(v: Contrast) {
    this.set('contrast', v);
  }

  protected setMotion(v: MotionPreference) {
    this.set('motion', v);
  }

  protected setVolume(v: SoundVolume) {
    this.sound.setVolume(v);
  }

  protected resetAccessibility() {
    this.display.resetAccessibility();
    this.sound.play(Cue.Remove);
  }

  protected resetAll() {
    this.display.resetAll();
    this.sound.play(Cue.Remove);
  }

  private options<T extends string>(choices: PanelChoice<T>[], prefix: string): SegmentOption<T>[] {
    return choices.map((c) => ({ value: c.value, label: this.i18n.t(c.label), icon: c.icon, testId: `${prefix}-${c.value}` }));
  }
}
