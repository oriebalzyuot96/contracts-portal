import { applyLegacyZeroZeroFieldSize } from '../../shared/components/document/pdf-viewer/pdf-files/pdf-text-files';
import {
  buildPdfFieldView,
  MeasureText,
  measureWithCanvas,
  TEXT_FIELD_TYPES,
} from './models/pdf-field-view.model';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

/**
 * A signature, stamp or initial already has its box, so filling it does not need the page measured.
 * A text value can grow into the page edge, and that fit needs the page width.
 */
export function valueUpdateNeedsPageSize(fields: readonly FieldInterfaceNew[]): boolean {
  return fields.some(field => TEXT_FIELD_TYPES.has(field.type));
}

/**
 * Sizes a text-type field to its content: a preset or empty size is replaced by one derived
 * from the font size, then the measured text size is stored so the saved size is the size
 * that was drawn.
 */
export function withContentSize(
  field: FieldInterfaceNew,
  lang: string,
  measure: MeasureText = measureWithCanvas
): FieldInterfaceNew {
  const sized: FieldInterfaceNew = {
    ...field,
    size: { ...(field.size ?? { width: 0, height: 0 }) },
  };
  const presetReplaced = applyLegacyZeroZeroFieldSize(sized);
  if (!TEXT_FIELD_TYPES.has(sized.type) || !sized.position) {
    return presetReplaced ? sized : field;
  }
  const resolved = buildPdfFieldView(sized, lang, measure).resolvedSize;
  if (resolved) sized.size = { ...resolved };
  const unchanged =
    sized.size.width === field.size?.width && sized.size.height === field.size?.height;
  return unchanged ? field : sized;
}
