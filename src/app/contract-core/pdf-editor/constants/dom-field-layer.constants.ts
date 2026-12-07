import { FieldBorderStyle } from '../enums/field-border-style.enum';
import type { FieldAppearance } from '../models/dom-field-layer-field-appearance.model';

/**
 * Where each part lives on the field: flat scalar properties, so undo, copy, paste, duplicate and
 * repeat-on-pages carry them like any other property. The backend does not store them yet; see
 * `FIELD_APPEARANCE_BACKEND` for the properties it needs.
 */
export const APPEARANCE_KEYS = {
  radius: 'appearanceRadius',
  borderStyle: 'appearanceBorderStyle',
  borderColor: 'appearanceBorderColor',
  fillOpacity: 'appearanceFillOpacity',
  opacity: 'appearanceOpacity',
} as const satisfies Record<keyof FieldAppearance, string>;

/** Where the backend's `TemplateFieldDtoV2.formatting` keeps each part. */
export const FIELD_APPEARANCE_BACKEND: Record<keyof FieldAppearance, string> = {
  radius: 'formatting.appearance.radius',
  borderStyle: 'formatting.appearance.borderStyle',
  borderColor: 'formatting.appearance.borderColor',
  fillOpacity: 'formatting.appearance.fillOpacity',
  opacity: 'formatting.appearance.opacity',
};

export const APPEARANCE_RADII: readonly number[] = [0, 2, 4, 8, 12, 16];

export const APPEARANCE_OPACITIES: readonly number[] = [1, 0.75, 0.5, 0.25];

export const APPEARANCE_FILL_OPACITIES: readonly number[] = [1, 0.75, 0.5, 0.25, 0];

export const APPEARANCE_BORDER_STYLES: readonly FieldBorderStyle[] = [
  FieldBorderStyle.None,
  FieldBorderStyle.Solid,
  FieldBorderStyle.Dashed,
  FieldBorderStyle.Dotted,
];

/** Edge colours offered: ink colours that print well on white paper. */
export const APPEARANCE_BORDER_COLORS: readonly string[] = [
  '#1f2937',
  '#4534e4',
  '#0091c7',
  '#16a34a',
  '#d97706',
  '#c81e2c',
];
