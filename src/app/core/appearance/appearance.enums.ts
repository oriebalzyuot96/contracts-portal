export enum ThemePreference {
  System = 'system',
  Light = 'light',
  Dark = 'dark',
}

export enum ThemeMode {
  Light = 'light',
  Dark = 'dark',
}

export enum TextSize {
  Small = 's',
  Default = 'm',
  Large = 'l',
  Larger = 'xl',
}

export enum Contrast {
  Normal = 'normal',
  High = 'high',
  Yellow = 'yellow',
  Greyscale = 'greyscale',
}

export enum DarkSurface {
  Navy = 'navy',
  Graphite = 'graphite',
  Black = 'black',
}

export enum MotionPreference {
  System = 'system',
  Reduce = 'reduce',
  Full = 'full',
}

export enum CursorSize {
  Normal = 'normal',
  Large = 'large',
  Larger = 'xl',
}

export enum ReadingSpacing {
  Normal = 'normal',
  Relaxed = 'relaxed',
}

export enum AppearanceStorageKey {
  Theme = 'cp-theme',
  Display = 'cp-display',
  Language = 'cp-lang',
  Data = 'cp-data-v1',
}

export function parseEnum<T extends Record<string, string>>(
  e: T,
  value: unknown,
  fallback: T[keyof T],
): T[keyof T] {
  return (Object.values(e) as string[]).includes(value as string) ? (value as T[keyof T]) : fallback;
}
