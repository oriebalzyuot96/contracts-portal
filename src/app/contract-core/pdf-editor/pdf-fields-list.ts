import { type FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { PdfMenuRecipient } from './models/menu-pdf-menu-recipient.model';
import type { FieldsListPage } from './models/fields-list-page.model';
import type { FieldsListGroup } from './models/fields-list-group.model';

/**
 * Every field grouped by the recipient it belongs to (`ownerOf` gives its recipient key), in the
 * screen's recipient order, then by page, top to bottom. Recipients without fields still show, so the
 * list also says who has nothing placed yet. Fields of no listed recipient come last.
 */
export function groupFields(
  fields: readonly FieldInterfaceNew[],
  recipients: readonly PdfMenuRecipient[] | null,
  ownerOf: (field: FieldInterfaceNew) => string | undefined
): FieldsListGroup[] {
  const sorted = [...fields].sort(
    (a, b) => a.page - b.page || (a.position?.y ?? 0) - (b.position?.y ?? 0) || (a.position?.x ?? 0) - (b.position?.x ?? 0)
  );
  const claimed = new Set<FieldInterfaceNew>();
  const groups: FieldsListGroup[] = [];
  for (const recipient of recipients ?? []) {
    const own = sorted.filter(field => !claimed.has(field) && ownerOf(field) === recipient.key);
    own.forEach(field => claimed.add(field));
    groups.push(group(recipient.key, recipient.name, recipient.color, own));
  }
  const rest = sorted.filter(field => !claimed.has(field));
  if (rest.length || !groups.length) groups.push(group('*', null, null, rest));
  return groups;
}

function group(key: string, name: string | null, color: string | null, fields: FieldInterfaceNew[]): FieldsListGroup {
  const pages: FieldsListPage[] = [];
  for (const field of fields) {
    const last = pages[pages.length - 1];
    if (last?.page === field.page) (last.fields as FieldInterfaceNew[]).push(field);
    else pages.push({ page: field.page, fields: [field] });
  }
  return { key, name, color, count: fields.length, required: fields.filter(f => f.required).length, pages };
}

/**
 * The groups with only the fields that match: the typed text (in the field type's name, the
 * recipient's name or "page N") and, when asked, required fields only. Recipients with no match
 * are left out while filtering, so the list shrinks to what was asked for.
 */
export function filterGroups(
  groups: readonly FieldsListGroup[],
  filter: { query: string; requiredOnly: boolean; labelOf: (field: FieldInterfaceNew) => string }
): FieldsListGroup[] {
  const query = filter.query.trim().toLowerCase();
  if (!query && !filter.requiredOnly) return [...groups];
  return groups
    .map(g => {
      const groupHit = !!query && (g.name ?? '').toLowerCase().includes(query);
      const keep = (field: FieldInterfaceNew): boolean =>
        (!filter.requiredOnly || !!field.required) &&
        (!query || groupHit || filter.labelOf(field).toLowerCase().includes(query) || String(field.page + 1) === query);
      const pages = g.pages
        .map(page => ({ page: page.page, fields: page.fields.filter(keep) }))
        .filter(page => page.fields.length > 0);
      const fields = pages.flatMap(page => page.fields);
      return { ...g, pages, count: fields.length, required: fields.filter(f => f.required).length };
    })
    .filter(g => g.count > 0);
}
