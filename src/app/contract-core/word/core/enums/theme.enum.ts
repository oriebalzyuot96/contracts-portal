/** What the user picked. System follows the operating system setting. */
export enum ThemePreference {
  System = 'system',
  Light = 'light',
  Dark = 'dark',
}

/** The theme on screen. */
export enum ThemeMode {
  Light = 'light',
  Dark = 'dark',
}

export function parseThemePreference(value: string | null): ThemePreference {
  return Object.values(ThemePreference).find((p) => p === value) ?? ThemePreference.System;
}
