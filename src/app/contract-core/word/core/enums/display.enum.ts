/** Size of the interface text (menus, panels, bars); the document keeps its own sizes. */
export enum TextSize {
  Small = 's',
  Default = 'm',
  Large = 'l',
  Larger = 'xl',
}

/** Colour contrast of the interface. Greyscale drops saturation from the whole screen. */
export enum Contrast {
  Normal = 'normal',
  High = 'high',
  Yellow = 'yellow',
  Greyscale = 'greyscale',
}

/** System follows the operating system's reduced-motion setting. */
export enum MotionPreference {
  System = 'system',
  Reduce = 'reduce',
  Full = 'full',
}

/** Accent palettes defined in tokens.css; Custom uses the colour the person picked. */
/** The editor's full colour themes: the neutrals, the desk and the accent together. */
export enum UiTheme {
  Indigo = 'indigo',
  Violet = 'violet',
}

export enum AccentPalette {
  Indigo = 'indigo',
  Teal = 'teal',
  Ocean = 'ocean',
  Emerald = 'emerald',
  Rose = 'rose',
  Amber = 'amber',
  Custom = 'custom',
}

/** Ink on a custom accent: whichever of dark or light reads better on it. */
export enum AccentInk {
  Light = 'light',
  Dark = 'dark',
}

export function parseEnum<T extends string>(values: Record<string, T>, value: unknown, fallback: T): T {
  return Object.values(values).find((v) => v === value) ?? fallback;
}
