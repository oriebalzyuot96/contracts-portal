import type { DetectedField } from './models/detected-field.model';
import type { PdfMenuRecipient } from './models/menu-pdf-menu-recipient.model';
import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { HostLayoutGroup } from './models/host-layout-group.model';

/**
 * Splits remembered fields by the recipient the screen lists for them, as detected fields it can
 * add one recipient at a time. Fields without a matching recipient go to the current one.
 */
export function groupLayoutForHost(
  fields: readonly FieldInterfaceNew[],
  recipients: readonly PdfMenuRecipient[]
): HostLayoutGroup[] {
  const fallback = recipients.find(recipient => recipient.current) ?? recipients[0];
  if (!fallback) return [];
  const groups = new Map<string, DetectedField[]>();
  for (const field of fields) {
    const owner =
      recipients.find(
        recipient =>
          !!field.filledBy &&
          (recipient.filledBy?.includes(field.filledBy) || recipient.key === field.filledBy)
      ) ?? fallback;
    const list = groups.get(owner.key) ?? [];
    list.push({
      page: field.page,
      type: field.type,
      x: field.position?.x ?? 0,
      y: field.position?.y ?? 0,
      width: field.size?.width ?? 0,
      height: field.size?.height ?? 0,
      label: '',
    });
    groups.set(owner.key, list);
  }
  return recipients
    .filter(recipient => groups.has(recipient.key))
    .map(recipient => ({ recipientKey: recipient.key, found: groups.get(recipient.key) ?? [] }));
}

/**
 * Adds remembered fields the way the screen adds detected ones: make each recipient current, add
 * their fields through the screen's own form, then hand the choice back to the recipient that was
 * current. The screen's rules still apply, so a field it refuses is skipped.
 */
export async function applyLayoutThroughHost(
  fields: readonly FieldInterfaceNew[],
  recipients: readonly PdfMenuRecipient[],
  pick: (key: string) => void,
  add: (found: readonly DetectedField[]) => void | Promise<unknown>
): Promise<void> {
  const original = recipients.find(recipient => recipient.current)?.key;
  for (const group of groupLayoutForHost(fields, recipients)) {
    pick(group.recipientKey);
    await new Promise(resolve => setTimeout(resolve));
    await add(group.found);
  }
  if (original) pick(original);
}
