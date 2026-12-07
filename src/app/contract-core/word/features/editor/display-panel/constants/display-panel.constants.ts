import { AccentPalette, Contrast, MotionPreference, TextSize, UiTheme } from '../../../../core/enums/display.enum';
import type { PanelChoice } from '../models/display-panel.model';
import { SoundVolume } from '../../../../core/enums/cue.enum';
import { ThemePreference } from '../../../../core/enums/theme.enum';

export const THEME_CHOICES: PanelChoice<ThemePreference>[] = [
  { value: ThemePreference.System, label: 'WORD_EDITOR_THEME_SYSTEM', icon: 'monitor' },
  { value: ThemePreference.Light, label: 'WORD_EDITOR_THEME_LIGHT', icon: 'sun' },
  { value: ThemePreference.Dark, label: 'WORD_EDITOR_THEME_DARK', icon: 'moon' },
];

export const UI_THEME_CHOICES: PanelChoice<UiTheme>[] = [
  { value: UiTheme.Indigo, label: 'WORD_EDITOR_UI_THEME_INDIGO' },
  { value: UiTheme.Violet, label: 'WORD_EDITOR_UI_THEME_VIOLET' },
];

/** Preset palettes; their colours are tokens (tokens.css), the swatches show them. */
export const ACCENT_CHOICES: PanelChoice<AccentPalette>[] = [
  { value: AccentPalette.Indigo, label: 'WORD_EDITOR_ACCENT_INDIGO' },
  { value: AccentPalette.Teal, label: 'WORD_EDITOR_ACCENT_TEAL' },
  { value: AccentPalette.Ocean, label: 'WORD_EDITOR_ACCENT_OCEAN' },
  { value: AccentPalette.Emerald, label: 'WORD_EDITOR_ACCENT_EMERALD' },
  { value: AccentPalette.Rose, label: 'WORD_EDITOR_ACCENT_ROSE' },
  { value: AccentPalette.Amber, label: 'WORD_EDITOR_ACCENT_AMBER' },
];

export const TEXT_SIZE_CHOICES: PanelChoice<TextSize>[] = [
  { value: TextSize.Small, label: 'WORD_EDITOR_TEXT_SIZE_SMALL' },
  { value: TextSize.Default, label: 'WORD_EDITOR_TEXT_SIZE_DEFAULT' },
  { value: TextSize.Large, label: 'WORD_EDITOR_TEXT_SIZE_LARGE' },
  { value: TextSize.Larger, label: 'WORD_EDITOR_TEXT_SIZE_LARGER' },
];

export const CONTRAST_CHOICES: PanelChoice<Contrast>[] = [
  { value: Contrast.Normal, label: 'WORD_EDITOR_CONTRAST_NORMAL' },
  { value: Contrast.High, label: 'WORD_EDITOR_CONTRAST_HIGH' },
  { value: Contrast.Yellow, label: 'WORD_EDITOR_CONTRAST_YELLOW' },
  { value: Contrast.Greyscale, label: 'WORD_EDITOR_CONTRAST_GREYSCALE' },
];

export const MOTION_CHOICES: PanelChoice<MotionPreference>[] = [
  { value: MotionPreference.System, label: 'WORD_EDITOR_MOTION_SYSTEM' },
  { value: MotionPreference.Reduce, label: 'WORD_EDITOR_MOTION_REDUCE' },
  { value: MotionPreference.Full, label: 'WORD_EDITOR_MOTION_FULL' },
];

export const VOLUME_CHOICES: PanelChoice<SoundVolume>[] = [
  { value: SoundVolume.Low, label: 'WORD_EDITOR_VOLUME_LOW' },
  { value: SoundVolume.Normal, label: 'WORD_EDITOR_VOLUME_NORMAL' },
  { value: SoundVolume.High, label: 'WORD_EDITOR_VOLUME_HIGH' },
];
