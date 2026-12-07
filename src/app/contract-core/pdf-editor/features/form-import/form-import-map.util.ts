import { FieldType as AcroFieldType } from '@contract-core/pdf-library/enums/interactive-field-type.enum';
import type { DetectedField } from '../../models/detected-field.model';
import { findFreeSpot } from '../../pdf-geometry';
import { type PdfRect } from '../../models/geometry-pdf-rect.model';
import { type PdfSize } from '../../models/geometry-pdf-size.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import type { AcroWidget, PlacedFieldRect } from '../../types/form-import.types';

const MIN_SIDE = 8;
const LABEL_MAX = 40;
const DATE_NAME = /date|dob|تاريخ/i;
const EMAIL_NAME = /e-?mail|بريد/i;

/** Whether a text field's name or label says it holds a date. */
export function looksLikeDate(name: string, label: string): boolean {
  return DATE_NAME.test(name) || DATE_NAME.test(label);
}

/**
 * The editor field a file's form field becomes: text, check box, signature; a date-like text
 * field becomes the signing date and an e-mail one an e-mail field; a radio button becomes a check
 * box; lists and anything else become text. Push buttons (actions, not values) are left out.
 */
export function appFieldType(widget: AcroWidget): FieldType | null {
  switch (widget.kind) {
    case AcroFieldType.Signature:
      return FieldType.Signature;
    case AcroFieldType.CheckBox:
    case AcroFieldType.RadioGroup:
      return FieldType.Checkbox;
    case AcroFieldType.Button:
      return null;
    case AcroFieldType.Text:
      if (widget.dateLike) return FieldType.SignDate;
      return EMAIL_NAME.test(widget.name) || EMAIL_NAME.test(widget.label)
        ? FieldType.Email
        : FieldType.Text;
    default:
      return FieldType.Text;
  }
}

/** The label shown for an imported field: the tooltip, else the last part of the name, readable. */
export function fieldLabel(widget: AcroWidget): string {
  const own = widget.label.trim() || widget.name.split('.').pop() || '';
  return own.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX);
}

/**
 * The editor fields for the widgets, in reading order (page, then top to bottom, then along the
 * line), each where its widget is. A field never covers another: one that would land on a field
 * already placed, or on one imported before it, goes to the nearest free spot on its page.
 */
export function planImport(
  widgets: readonly AcroWidget[],
  placed: readonly PlacedFieldRect[],
  pageSize: (page: number) => PdfSize | null
): DetectedField[] {
  const taken = new Map<number, PdfRect[]>();
  for (const { page, x, y, width, height } of placed) {
    const list = taken.get(page) ?? [];
    list.push({ x, y, width, height });
    taken.set(page, list);
  }
  const ordered = [...widgets].sort(
    (a, b) => a.page - b.page || a.rect.y - b.rect.y || a.rect.x - b.rect.x
  );
  const found: DetectedField[] = [];
  for (const widget of ordered) {
    const type = appFieldType(widget);
    if (!type) continue;
    const others = taken.get(widget.page) ?? [];
    const spot = findFreeSpot(
      {
        x: widget.rect.x,
        y: widget.rect.y,
        width: Math.max(MIN_SIDE, widget.rect.width),
        height: Math.max(MIN_SIDE, widget.rect.height),
      },
      others,
      pageSize(widget.page)
    );
    others.push(spot);
    taken.set(widget.page, others);
    found.push({ page: widget.page, type, ...spot, label: fieldLabel(widget) });
  }
  return found;
}
