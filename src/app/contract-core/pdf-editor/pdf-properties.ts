import { FieldInterfaceNew, Formatting } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { findFreeSpot, rectOf } from './pdf-geometry';
import { PdfRect } from './models/geometry-pdf-rect.model';
import { PdfSize } from './models/geometry-pdf-size.model';
import { MIN_FONT_SIZE, MAX_FONT_SIZE, DEFAULT_TEXT_STYLE } from './constants/properties.constants';
import type { PropertySections } from './models/properties-property-sections.model';
import type { TextStyle } from './types/properties-text-style.types';

const TEXT_TYPES = new Set<FieldType>([
  FieldType.Text,
  FieldType.FullName,
  FieldType.Email,
  FieldType.Company,
  FieldType.JobTitle,
  FieldType.Mobile,
  FieldType.Barcode,
]);

const FORMATTED_TYPES = new Set<FieldType>([
  ...TEXT_TYPES,
  FieldType.HijriDate,
  FieldType.SignDate,
  FieldType.Dropdown,
  FieldType.RadioGroup,
  FieldType.Checkbox,
]);

const IMAGE_LIKE_TYPES: ReadonlySet<FieldType> = new Set([
  FieldType.Stamp,
  FieldType.Signature,
  FieldType.Initials,
  FieldType.Image,
]);

/** Fields drawn as a picture, whose label is the description a screen reader announces (alt text). */
export function isImageLike(type: FieldType): boolean {
  return IMAGE_LIKE_TYPES.has(type);
}

export function sectionsFor(type: FieldType): PropertySections {
  return { value: TEXT_TYPES.has(type), format: FORMATTED_TYPES.has(type) };
}

/**
 * The position and size a numeric edit leads to: at least 1pt in size, kept inside the page, and
 * moved to the nearest free spot so it never lands on another field.
 */
export function geometryChange(
  field: FieldInterfaceNew,
  change: Partial<PdfRect>,
  page: PdfSize | null,
  others: readonly PdfRect[]
): { position: { x: number; y: number }; size: { width: number; height: number } } {
  const current = rectOf(field);
  const wanted: PdfRect = {
    x: change.x ?? current.x,
    y: change.y ?? current.y,
    width: Math.max(1, change.width ?? current.width),
    height: Math.max(1, change.height ?? current.height),
  };
  const spot = findFreeSpot(wanted, others, page);
  return {
    position: { x: spot.x, y: spot.y },
    size: { width: spot.width, height: spot.height },
  };
}
/**
 * The text style alone. `color` and `borderColor` are the recipient colour the field is drawn
 * in, not a text colour, so they never travel from one field to another.
 */
export function textStyleOf(field: FieldInterfaceNew): TextStyle {
  const { fontFamily, fontSize, bold, italic, underline } = {
    ...DEFAULT_TEXT_STYLE,
    ...field.formatting,
  };
  return { fontFamily, fontSize, bold, italic, underline };
}

export function formattingChange(
  field: FieldInterfaceNew,
  change: Partial<TextStyle>
): { formatting: Formatting } {
  const next = { ...DEFAULT_TEXT_STYLE, ...field.formatting, ...change } as Formatting;
  next.fontSize = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(next.fontSize)));
  const label = (field.formatting as { label?: unknown } | undefined)?.label;
  if (label && typeof label === 'object') {
    const style: Partial<TextStyle> = { ...change };
    if (style.fontSize !== undefined) style.fontSize = next.fontSize;
    (next as Formatting & { label: object }).label = { ...label, ...style };
  }
  return { formatting: next };
}
