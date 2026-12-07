import { FormImportSkipReason } from '../../enums/form-import-skip-reason.enum';
import type { FormImportRow } from '../../models/form-import-row.model';
import type { AcroWidget, FormImportRefusal } from '../../types/form-import.types';
import { appFieldType } from './form-import-map.util';

/**
 * The file's form fields as rows, in reading order (page, then top to bottom, then along the
 * line), each with the field it becomes and, when the screen would not take it, why. Given the
 * shown document's page count, a field on a page beyond it is never added.
 */
export function importRows(
  widgets: readonly AcroWidget[],
  refusal?: FormImportRefusal | null,
  pageCount: number | null = null
): FormImportRow[] {
  return widgets
    .map((widget, id) => ({ widget, id }))
    .sort(
      (a, b) =>
        a.widget.page - b.widget.page ||
        a.widget.rect.y - b.widget.rect.y ||
        a.widget.rect.x - b.widget.rect.x
    )
    .map(({ widget, id }) => {
      const type = appFieldType(widget);
      const missing = pageCount !== null && widget.page >= pageCount;
      const skip = !type
        ? FormImportSkipReason.Button
        : missing
          ? FormImportSkipReason.MissingPage
          : (refusal?.(type, widget.page) ?? null);
      return { id, name: widget.name, type, page: widget.page, skip };
    });
}
