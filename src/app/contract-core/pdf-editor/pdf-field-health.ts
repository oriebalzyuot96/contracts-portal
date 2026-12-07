import { type FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { fieldKey } from './shared/helper/field-key';
import { overlaps, rectOf } from './pdf-geometry';
import { type PdfRect } from './models/geometry-pdf-rect.model';
import { type PdfSize } from './models/geometry-pdf-size.model';
import type { FieldIssue } from './models/field-health-field-issue.model';
import { MIN_USABLE } from './constants/field-health.constants';

const ONE_PER_PAGE = new Set<FieldType>([FieldType.Signature, FieldType.Initials]);

/**
 * Index pairs (i < j) of rectangles that overlap, in the order a nested loop over i then j finds
 * them. Sweeping along x compares only rectangles that share a stretch of x.
 */
export function overlappingPairs(rects: readonly PdfRect[]): [number, number][] {
  const byX = rects.map((_, index) => index).sort((a, b) => rects[a].x - rects[b].x);
  const pairs: [number, number][] = [];
  for (let n = 0; n < byX.length; n++) {
    const a = byX[n];
    const right = rects[a].x + rects[a].width;
    for (let m = n + 1; m < byX.length; m++) {
      const b = byX[m];
      if (rects[b].x >= right) break;
      if (overlaps(rects[a], rects[b])) pairs.push(a < b ? [a, b] : [b, a]);
    }
  }
  return pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

/**
 * The problems to fix before a document goes out: fields too small to use, fields partly off the
 * page, fields lying over each other, and a second signature or initials of one recipient on a
 * page. `owner` names a field's recipient; fields with no owner are never called duplicates.
 * Pages are numbered as in the fields.
 */
export function checkFields(
  fields: readonly FieldInterfaceNew[],
  pageSize: (page: number) => PdfSize | null,
  owner: (field: FieldInterfaceNew) => string | null = () => null
): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const byPage = new Map<number, FieldInterfaceNew[]>();
  for (const field of fields) {
    const page = field.page ?? 0;
    const list = byPage.get(page);
    if (list) list.push(field);
    else byPage.set(page, [field]);
  }
  for (const page of [...byPage.keys()].sort((a, b) => a - b)) {
    const list = byPage.get(page)!;
    const size = pageSize(page);
    const rects = list.map(rectOf);
    list.forEach((field, index) => {
      const rect = rects[index];
      if (rect.width < MIN_USABLE || rect.height < MIN_USABLE) {
        issues.push({ kind: 'tooSmall', page, fieldIds: [fieldKey(field)] });
      }
      if (
        size &&
        (rect.x < 0 || rect.y < 0 || rect.x + rect.width > size.width || rect.y + rect.height > size.height)
      ) {
        issues.push({ kind: 'outsidePage', page, fieldIds: [fieldKey(field)] });
      }
    });
    for (const [i, j] of overlappingPairs(rects)) {
      issues.push({ kind: 'overlapping', page, fieldIds: [fieldKey(list[i]), fieldKey(list[j])] });
    }
    const seen = new Map<string, FieldInterfaceNew>();
    for (const field of list) {
      const who = owner(field);
      if (!who || !ONE_PER_PAGE.has(field.type)) continue;
      const key = `${field.type}|${who}`;
      const first = seen.get(key);
      if (first) {
        issues.push({
          kind: 'duplicateOnPage',
          page,
          fieldIds: [fieldKey(first), fieldKey(field)],
        });
      } else {
        seen.set(key, field);
      }
    }
  }
  return issues;
}
