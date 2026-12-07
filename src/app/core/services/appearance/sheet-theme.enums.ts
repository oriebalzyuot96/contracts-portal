/** How a contract's pages are tinted on screen. The file itself is never changed. */
export enum SheetTheme {
  Original = 'original',
  Warm = 'warm',
  Dark = 'dark',
  Black = 'black',
  ContrastLight = 'contrast-light',
  ContrastDark = 'contrast-dark',
  YellowOnBlack = 'yellow-on-black',
  BlackOnYellow = 'black-on-yellow',
  Grey = 'grey',
  SaturationLow = 'saturation-low',
  SaturationHigh = 'saturation-high',
}

export enum SheetThemeGroup {
  Paper = 'paper',
  Contrast = 'contrast',
  Colour = 'colour',
}

export interface SheetThemeOption {
  value: SheetTheme;
  label: string;
}

export interface SheetThemeSection {
  group: SheetThemeGroup;
  label: string;
  options: readonly SheetThemeOption[];
}

export const SHEET_THEME_SECTIONS: readonly SheetThemeSection[] = [
  {
    group: SheetThemeGroup.Paper,
    label: 'SHEET_THEME_GROUP_PAPER',
    options: [
      { value: SheetTheme.Original, label: 'SHEET_THEME_ORIGINAL' },
      { value: SheetTheme.Warm, label: 'SHEET_THEME_WARM' },
      { value: SheetTheme.Dark, label: 'SHEET_THEME_DARK' },
      { value: SheetTheme.Black, label: 'SHEET_THEME_BLACK' },
    ],
  },
  {
    group: SheetThemeGroup.Contrast,
    label: 'SHEET_THEME_GROUP_CONTRAST',
    options: [
      { value: SheetTheme.ContrastLight, label: 'SHEET_THEME_CONTRAST_LIGHT' },
      { value: SheetTheme.ContrastDark, label: 'SHEET_THEME_CONTRAST_DARK' },
      { value: SheetTheme.YellowOnBlack, label: 'SHEET_THEME_YELLOW_ON_BLACK' },
      { value: SheetTheme.BlackOnYellow, label: 'SHEET_THEME_BLACK_ON_YELLOW' },
    ],
  },
  {
    group: SheetThemeGroup.Colour,
    label: 'SHEET_THEME_GROUP_COLOUR',
    options: [
      { value: SheetTheme.Grey, label: 'SHEET_THEME_GREY' },
      { value: SheetTheme.SaturationLow, label: 'SHEET_THEME_SATURATION_LOW' },
      { value: SheetTheme.SaturationHigh, label: 'SHEET_THEME_SATURATION_HIGH' },
    ],
  },
];

export const SHEET_THEME_STORAGE_KEY = 'dc-sheet-themes';
export const SHEET_THEME_MAX_SAVED = 200;
