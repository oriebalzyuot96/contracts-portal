import type { ColorScheme, FontScheme } from '../../../../engine/doc-theme';
import type { DesignLook } from '../../../../engine/design-defaults';

export interface StoredSchemes {
  colors: ColorScheme[];
  fonts: FontScheme[];
}

/** What a new blank document starts with; a null part keeps the built-in look. */
export type DesignDefaults = DesignLook;
