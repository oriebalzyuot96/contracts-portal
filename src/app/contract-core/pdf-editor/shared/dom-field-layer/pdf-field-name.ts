/**
 * What a screen reader says for a placed field: its kind, then its own label when it has one,
 * then whose field it is and its page, e.g. "Signature, Tenant signature, Rama, Page 2". While
 * signing, its state (required, completed, read only) comes last.
 */
export function fieldAccessibleName(
  typeLabel: string,
  description: string | null | undefined,
  owner: string | null | undefined,
  state?: string | null,
  page?: string | null
): string {
  return [typeLabel, description, owner, page, state]
    .map(part => part?.trim() ?? '')
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(', ');
}
