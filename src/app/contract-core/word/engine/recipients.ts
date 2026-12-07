import { SignatureField, Signer, SIGNER_COLORS } from './fields';
import { cssColor } from './safe';

/** A person the host's form names to fill fields; the id is the host's own (a recipient UUID, for one). */
export interface Recipient {
  id: string;
  name: string;
  color?: string;
}

/**
 * The signers the fields are assigned to, taken from the host's recipients. A recipient without a
 * colour keeps the one the document saved for it, or gets the next palette colour.
 */
export function signersFor(recipients: readonly Recipient[], saved: readonly Signer[]): Signer[] {
  const seen = new Set<string>();
  const out: Signer[] = [];
  for (const r of recipients) {
    const id = String(r.id ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const color = (r.color && cssColor(r.color)) || saved.find((s) => s.id === id)?.color || SIGNER_COLORS[out.length % SIGNER_COLORS.length];
    out.push({ id, name: String(r.name ?? '').trim() || id, color });
  }
  return out;
}

export function sameSigners(a: readonly Signer[], b: readonly Signer[]): boolean {
  return a.length === b.length && a.every((s, i) => s.id === b[i].id && s.name === b[i].name && s.color === b[i].color);
}

/** Fields whose recipient is no longer in the list; they keep their assignment until it is changed. */
export function unassigned(fields: readonly SignatureField[], signers: readonly Signer[]): SignatureField[] {
  const ids = new Set(signers.map((s) => s.id));
  return fields.filter((f) => !ids.has(f.signerId));
}

/** Fields grouped by recipient in the recipients' order, then those whose recipient is gone (signer null). */
export function groupBySigner(fields: readonly SignatureField[], signers: readonly Signer[]): { signer: Signer | null; fields: SignatureField[] }[] {
  const bySigner = new Map<string, SignatureField[]>();
  for (const f of fields) {
    const list = bySigner.get(f.signerId);
    if (list) list.push(f);
    else bySigner.set(f.signerId, [f]);
  }
  const groups: { signer: Signer | null; fields: SignatureField[] }[] = signers
    .map((signer) => ({ signer, fields: (bySigner.get(signer.id) ?? []).slice() }))
    .filter((g) => g.fields.length);
  const rest = unassigned(fields, signers);
  if (rest.length) groups.push({ signer: null, fields: rest });
  return groups;
}
