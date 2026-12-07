export enum ThemePreference {
  System = 'system',
  Light = 'light',
  Dark = 'dark',
  /** Light pages and cards inside a dark frame (top bar, steps, action bar, page background). */
  Mixed = 'mixed',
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

/** The background family of the dark theme. */
export enum DarkSurface {
  Navy = 'navy',
  Graphite = 'graphite',
  Black = 'black',
}

export enum MotionPreference {
  System = 'system',
  Reduce = 'reduce',
  /** Animations keep playing, slower and quieter. */
  Gentle = 'gentle',
  Full = 'full',
  /** Interface motion stays off and the three-dimensional scenes are drawn still. */
  Scenes = 'scenes',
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

export enum SoundCue {
  Tick = 'tick',
  Open = 'open',
  Switch = 'switch',
  Notify = 'notify',
  Success = 'success',
  Error = 'error',
}

/** Keys in localStorage. The boot script in index.html reads the first two before Angular starts. */
export enum AppearanceStorageKey {
  Theme = 'dc-theme',
  Display = 'dc-display',
  Sound = 'dc-sound',
}

export function parseEnum<T extends Record<string, string>>(
  e: T,
  value: unknown,
  fallback: T[keyof T]
): T[keyof T] {
  return (Object.values(e) as string[]).includes(value as string)
    ? (value as T[keyof T])
    : fallback;
}
