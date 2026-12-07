import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';

export interface FitPageSize {
  readonly width: number;
  readonly height: number;
}

const GAP = 4;
const PAGE_MARGIN = 4;
const MIN_WIDTH = 24;

function rowsOverlap(a: FieldInterfaceNew, b: FieldInterfaceNew): boolean {
  const aTop = a.position?.y ?? 0;
  const bTop = b.position?.y ?? 0;
  return aTop < bTop + (b.size?.height ?? 0) && bTop < aTop + (a.size?.height ?? 0);
}

/**
 * A text field grows with what is typed in it. This keeps that growth on the page and out of the
 * fields beside it: a field that grew wider than it was stops short of the page edge and of the
 * nearest field on its row, and its text is cut with an ellipsis instead of covering them.
 * `before` gives each field's width before it grew; fields that did not grow are left alone.
 */
export function fitGrownFields(
  grown: readonly FieldInterfaceNew[],
  before: readonly FieldInterfaceNew[],
  others: readonly FieldInterfaceNew[],
  pageSizeOf: (page: number) => FitPageSize | null,
  keyOf: (field: FieldInterfaceNew) => string
): FieldInterfaceNew[] {
  const widthBefore = new Map(before.map(field => [keyOf(field), field.size?.width ?? 0]));
  const everyone = new Map<string, FieldInterfaceNew>();
  for (const field of [...others, ...grown]) everyone.set(keyOf(field), field);

  return grown.map(field => {
    const width = field.size?.width ?? 0;
    if (!field.position || !field.size) return field;
    const original = widthBefore.get(keyOf(field)) ?? width;
    const left = field.position.x;
    const page = pageSizeOf(field.page ?? 0);
    const pageLimit = page ? Math.max(MIN_WIDTH, page.width - PAGE_MARGIN - left) : Infinity;
    let fitted = Math.min(width, pageLimit);
    if (width > original) {
      let neighbourLimit = Infinity;
      for (const other of everyone.values()) {
        if (keyOf(other) === keyOf(field)) continue;
        if ((other.page ?? 0) !== (field.page ?? 0) || !other.position || !other.size) continue;
        if (other.position.x <= left || !rowsOverlap(field, other)) continue;
        neighbourLimit = Math.min(neighbourLimit, other.position.x - GAP - left);
      }
      fitted = Math.min(fitted, Math.max(Math.min(original, pageLimit), neighbourLimit));
    }
    return fitted === width ? field : { ...field, size: { ...field.size, width: fitted } };
  });
}
