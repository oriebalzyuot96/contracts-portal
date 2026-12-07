import { FieldBorderStyle } from '../enums/field-border-style.enum';

/**
 * One field's own look, set in its settings panel. Every part is optional: a missing part keeps
 * the editor's default (the global corner roundness, the recipient's colour, a solid edge, full
 * opacity).
 */
export interface FieldAppearance {
  /** Corner roundness in PDF points. */
  radius?: number;
  borderStyle?: FieldBorderStyle;
  /** Edge colour as #rrggbb; it is drawn on the page, so it stays the same in every theme. */
  borderColor?: string;
  /** Opacity of the fill alone, 0 to 1. */
  fillOpacity?: number;
  /** Opacity of the whole field, 0 to 1. */
  opacity?: number;
}
