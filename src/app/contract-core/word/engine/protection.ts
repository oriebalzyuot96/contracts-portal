/**
 * Restrict editing: w:documentProtection in settings.xml (ECMA-376 Part 1 17.15.1.29). The
 * element is kept as it was read; only what the editor changes is rewritten. Hashing lives in
 * crypto/protection-lock.ts, loaded when a password is checked or set.
 */
import { attr, make, W_NS } from './xml';
import { ProtectionKind } from './protection.enum';

export { ProtectionKind };

export interface DocProtection {
  kind: ProtectionKind;
  enforced: boolean;
  /** A password hash is stored, so stopping needs the password. */
  hasPassword: boolean;
  /** The element as written in the file, attributes and all. */
  el: Element;
}

const KINDS: readonly ProtectionKind[] = [
  ProtectionKind.None,
  ProtectionKind.ReadOnly,
  ProtectionKind.Comments,
  ProtectionKind.TrackedChanges,
  ProtectionKind.Forms,
];
/** Hash attributes of the Transitional (crypt*) and Strict-style (algorithmName...) forms. */
export const HASH_ATTRS = [
  'cryptProviderType',
  'cryptAlgorithmClass',
  'cryptAlgorithmType',
  'cryptAlgorithmSid',
  'cryptSpinCount',
  'cryptProvider',
  'algIdExt',
  'algIdExtSource',
  'cryptProviderTypeExt',
  'cryptProviderTypeExtSource',
  'hash',
  'salt',
  'algorithmName',
  'hashValue',
  'saltValue',
  'spinCount',
];

export function readProtection(settings: Element | null | undefined): DocProtection | null {
  const el = settings
    ? Array.from(settings.children).find(
        c => c.namespaceURI === W_NS && c.localName === 'documentProtection'
      )
    : null;
  if (!el) return null;
  const edit = attr(el, 'edit') as ProtectionKind | null;
  const enforcement = el.hasAttributeNS(W_NS, 'enforcement')
    ? onOffValue(attr(el, 'enforcement'))
    : false;
  return {
    kind: edit && KINDS.includes(edit) ? edit : ProtectionKind.None,
    enforced: enforcement,
    hasPassword: !!(attr(el, 'hash') || attr(el, 'hashValue')),
    el,
  };
}

/** ST_OnOff: '1', 'true' and 'on' are on. */
function onOffValue(v: string | null): boolean {
  return v === '1' || v === 'true' || v === 'on';
}

/** Restrictions that stop typing everywhere except editable ranges. */
export function rangesApply(p: DocProtection | null): boolean {
  return (
    !!p?.enforced && (p.kind === ProtectionKind.ReadOnly || p.kind === ProtectionKind.Comments)
  );
}

/** A new protection element: the kind, enforcement and the hash attributes given. */
export function protectionElement(
  kind: ProtectionKind,
  enforced: boolean,
  hash: Record<string, string>
): Element {
  const el = make('documentProtection', { edit: kind });
  el.setAttributeNS(W_NS, 'w:enforcement', enforced ? '1' : '0');
  for (const [k, v] of Object.entries(hash)) el.setAttributeNS(W_NS, 'w:' + k, v);
  return el;
}

/** The same protection, no longer enforced and without its password, as Word leaves it. */
export function stoppedElement(p: DocProtection): Element {
  const el = p.el.cloneNode(true) as Element;
  for (const name of HASH_ATTRS) el.removeAttributeNS(W_NS, name);
  el.setAttributeNS(W_NS, 'w:enforcement', '0');
  return el;
}
