/**
 * Checking and setting the password of w:documentProtection. Loaded on demand with the rest of
 * the cryptography so it stays out of the first download.
 */
import { DocProtection } from '../protection';
import { attr } from '../xml';
import { digestName, protectionHash } from './protection-hash';

/** What Word 2013 and later write: SHA-512 with 100000 spins and a 16-byte salt. */
const SPIN = 100000;
const SALT_BYTES = 16;

const b64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64 = (b: Uint8Array): string => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));

/** Whether the password opens this protection; true when no password is stored. */
export async function checkPassword(p: DocProtection, password: string): Promise<boolean> {
  const el = p.el;
  const hash = attr(el, 'hashValue') ?? attr(el, 'hash');
  const salt = attr(el, 'saltValue') ?? attr(el, 'salt');
  if (!hash) return true;
  const digest = digestName(attr(el, 'algorithmName'), attr(el, 'cryptAlgorithmSid'));
  if (!digest || !salt) throw new Error('unsupported hash');
  const spin = Number(attr(el, 'spinCount') ?? attr(el, 'cryptSpinCount') ?? 0);
  const got = await protectionHash(password, b64(salt), spin, digest);
  return toB64(got) === hash;
}

/** Hash attributes for a new password in Word's Transitional form, or none for no password. */
export async function passwordAttributes(password: string): Promise<Record<string, string>> {
  if (!password) return {};
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await protectionHash(password, salt, SPIN, 'SHA-512');
  return {
    cryptProviderType: 'rsaAES',
    cryptAlgorithmClass: 'hash',
    cryptAlgorithmType: 'typeAny',
    cryptAlgorithmSid: '14',
    cryptSpinCount: String(SPIN),
    hash: toB64(hash),
    salt: toB64(salt),
  };
}
