import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import {
  Contrast,
  CursorSize,
  DarkSurface,
  MotionPreference,
  ReadingSpacing,
  TextSize,
  ThemePreference,
} from '../../core/appearance/appearance.enums';
import { DisplayService } from '../../core/appearance/display.service';
import { ThemeService } from '../../core/appearance/theme.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { DialogComponent } from '../../shared/ui/dialog/dialog.component';
import { DialogVariant } from '../../shared/ui/dialog/dialog.enums';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { SegmentedComponent } from '../../shared/ui/segmented/segmented.component';
import { SelectOption } from '../../shared/ui/select/select.types';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';

@Component({
  selector: 'app-appearance-panel',
  imports: [DialogComponent, SegmentedComponent, SwitchComponent, IconComponent, TranslatePipe],
  templateUrl: './appearance-panel.component.html',
  styleUrl: './appearance-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppearancePanelComponent {
  readonly open = input(false);
  readonly closed = output<void>();

  protected readonly theme = inject(ThemeService);
  protected readonly display = inject(DisplayService);
  private readonly i18n = inject(I18nService);
  protected readonly drawer = DialogVariant.Drawer;
  protected readonly s = this.display.settings;

  protected readonly themeOptions = computed<SelectOption<ThemePreference>[]>(() => [
    { value: ThemePreference.System, label: this.i18n.t('appearance.system') },
    { value: ThemePreference.Light, label: this.i18n.t('appearance.light') },
    { value: ThemePreference.Dark, label: this.i18n.t('appearance.dark') },
  ]);

  protected readonly surfaceOptions = computed<SelectOption<DarkSurface>[]>(() => [
    { value: DarkSurface.Navy, label: this.i18n.t('appearance.navy') },
    { value: DarkSurface.Graphite, label: this.i18n.t('appearance.graphite') },
    { value: DarkSurface.Black, label: this.i18n.t('appearance.black') },
  ]);

  protected readonly contrastOptions = computed<SelectOption<Contrast>[]>(() => [
    { value: Contrast.Normal, label: this.i18n.t('appearance.contrastNormal') },
    { value: Contrast.High, label: this.i18n.t('appearance.contrastHigh') },
    { value: Contrast.Yellow, label: this.i18n.t('appearance.contrastYellow') },
    { value: Contrast.Greyscale, label: this.i18n.t('appearance.contrastGrey') },
  ]);

  protected readonly motionOptions = computed<SelectOption<MotionPreference>[]>(() => [
    { value: MotionPreference.System, label: this.i18n.t('appearance.system') },
    { value: MotionPreference.Reduce, label: this.i18n.t('appearance.motionReduce') },
    { value: MotionPreference.Full, label: this.i18n.t('appearance.motionFull') },
  ]);

  protected readonly cursorOptions = computed<SelectOption<CursorSize>[]>(() => [
    { value: CursorSize.Normal, label: this.i18n.t('appearance.cursorNormal') },
    { value: CursorSize.Large, label: this.i18n.t('appearance.cursorLarge') },
    { value: CursorSize.Larger, label: this.i18n.t('appearance.cursorLarger') },
  ]);

  protected readonly textLabel = computed(() => {
    const map: Record<TextSize, string> = {
      [TextSize.Small]: '92%',
      [TextSize.Default]: '100%',
      [TextSize.Large]: '112%',
      [TextSize.Larger]: '125%',
    };
    return map[this.s().textSize];
  });

  protected readonly relaxed = computed(() => this.s().spacing === ReadingSpacing.Relaxed);

  protected setSpacing(on: boolean): void {
    this.display.set('spacing', on ? ReadingSpacing.Relaxed : ReadingSpacing.Normal);
  }
}
