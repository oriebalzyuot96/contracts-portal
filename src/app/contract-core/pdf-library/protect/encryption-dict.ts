/**
 * The encryption dictionary of the standard security handler (ISO 32000-2, 7.6.4.2): reading
 * the entries the key derivations need, authenticating a password against them, and building
 * the dictionary of a newly protected file.
 */
import type { PdfContext } from '../context';
import { PdfArray, PdfDict, PdfHexString, PdfString, type PdfObject } from '../objects';
import { ProtectErrorCode } from '../enums/protect-error-code.enum';
import { ProtectionAlgorithm } from '../enums/protection-algorithm.enum';
import { PdfProtectError } from './errors';
import { authenticateLegacy, createLegacyKeys } from './legacy-keys';
import { authenticateModern, createModernKeys } from './modern-keys';
import { permissionBits } from './permissions';
import type {
  Authentication,
  EncryptionEntries,
  NewEncryption,
  ProtectOptions,
  RandomSource,
} from '../types/protect.types';
import { legacyPasswordBytes, modernPasswordBytes } from './saslprep';

const FILTER_NAME = 'StdCF';
const EMPTY = new Uint8Array(0);

const unsupported = (message: string) =>
  new PdfProtectError(ProtectErrorCode.UnsupportedHandler, message);

function bytesOf(object: PdfObject | undefined): Uint8Array {
  return object instanceof PdfString || object instanceof PdfHexString ? object.bytes : EMPTY;
}

/** The first element of the trailer /ID, or nothing. */
export function documentId(context: PdfContext): Uint8Array {
  const id = context.lookupMaybe(context.trailerInfo.ID, PdfArray);
  return id ? bytesOf(context.lookup(id.get(0))) : EMPTY;
}

/** The method of a crypt filter named by /StmF or /StrF: V2 (RC4), AESV2, AESV3 or Identity. */
function filterMethod(dict: PdfDict, key: string): string {
  const name = dict.name(key) ?? 'Identity';
  if (name === 'Identity') return name;
  const method = dict.lookupMaybe('CF', PdfDict)?.lookupMaybe(name, PdfDict)?.name('CFM');
  return method === undefined || method === 'None' ? 'Identity' : method;
}

function usesAes(dict: PdfDict, version: number): boolean {
  if (version < 4) return false;
  const method = filterMethod(dict, 'StmF');
  if (method !== filterMethod(dict, 'StrF'))
    throw unsupported('Strings and streams are protected with different crypt filters');
  if (method === 'AESV2' || method === 'AESV3') return true;
  if (method === 'V2') return false;
  throw unsupported(`Crypt filter method ${method} is not supported`);
}

/** The file's encryption entries; null when it is not encrypted. */
export function readEncryptionEntries(context: PdfContext): EncryptionEntries | null {
  if (context.trailerInfo.Encrypt === undefined) return null;
  const dict = context.lookupMaybe(context.trailerInfo.Encrypt, PdfDict);
  if (!dict)
    throw new PdfProtectError(
      ProtectErrorCode.MalformedEncryption,
      'The encryption dictionary is missing'
    );
  if (dict.name('Filter') !== 'Standard')
    throw unsupported('Only the standard (password) security handler is supported');
  const version = dict.number('V') ?? 0;
  const revision = dict.number('R') ?? 0;
  if (![1, 2, 4, 5].includes(version) || revision < 2 || revision > 6)
    throw unsupported(`Security handler V${version} R${revision} is not supported`);
  const aes = usesAes(dict, version);
  const declared = Math.floor((dict.number('Length') ?? 40) / 8);
  let keyBytes = Math.max(5, Math.min(16, Number.isFinite(declared) ? declared : 5));
  if (revision === 2) keyBytes = 5;
  if (version === 4 && aes) keyBytes = 16;
  if (version === 5) keyBytes = 32;
  const metadata = dict.lookup('EncryptMetadata');
  return {
    version,
    revision,
    keyBytes,
    o: bytesOf(dict.lookup('O')),
    u: bytesOf(dict.lookup('U')),
    oe: bytesOf(dict.lookup('OE')),
    ue: bytesOf(dict.lookup('UE')),
    perms: bytesOf(dict.lookup('Perms')),
    permissionBits: (dict.number('P') ?? -1) | 0,
    encryptMetadata: metadata?.toString() !== 'false',
    id: documentId(context),
    aes,
  };
}

const lowBytes = (text: string) => Uint8Array.from(text, char => char.charCodeAt(0) & 0xff);

function sameArray(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** The forms of a password worth trying: as the format says first, then as lax writers store it. */
function passwordForms(entries: EncryptionEntries, password: string): Uint8Array[] {
  const forms: Uint8Array[] = [];
  const add = (make: () => Uint8Array) => {
    try {
      const form = make();
      if (!forms.some(known => sameArray(known, form))) forms.push(form);
    } catch (error) {
      if (!(error instanceof PdfProtectError)) throw error;
    }
  };
  if (entries.revision >= 5) {
    add(() => modernPasswordBytes(password));
    add(() => new TextEncoder().encode(password).subarray(0, 127));
  } else {
    add(() => legacyPasswordBytes(password));
    add(() => lowBytes(password.slice(0, 64)));
  }
  return forms;
}

/** The file key a password unlocks and whether it is the user or the owner password, or null. */
export async function authenticate(
  entries: EncryptionEntries,
  password: string
): Promise<Authentication | null> {
  for (const form of passwordForms(entries, password)) {
    const found =
      entries.revision >= 5
        ? await authenticateModern(entries, form)
        : authenticateLegacy(entries, form);
    if (found) return found;
  }
  return null;
}

/** The entries and file key of a new encryption for these options. */
export async function createEncryption(
  options: ProtectOptions,
  id: Uint8Array,
  random: RandomSource
): Promise<NewEncryption> {
  if (!options.ownerPassword)
    throw new PdfProtectError(
      ProtectErrorCode.MissingOwnerPassword,
      'An owner password is required to protect a document'
    );
  const modern = (options.algorithm ?? ProtectionAlgorithm.Aes256) === ProtectionAlgorithm.Aes256;
  const base: EncryptionEntries = {
    version: modern ? 5 : 4,
    revision: modern ? 6 : 4,
    keyBytes: modern ? 32 : 16,
    o: EMPTY,
    u: EMPTY,
    oe: EMPTY,
    ue: EMPTY,
    perms: EMPTY,
    permissionBits: permissionBits(options.permissions),
    encryptMetadata: options.encryptMetadata ?? true,
    id,
    aes: true,
  };
  const user = options.userPassword ?? '';
  if (!modern) {
    const keys = createLegacyKeys(
      base,
      legacyPasswordBytes(user),
      legacyPasswordBytes(options.ownerPassword)
    );
    return { entries: { ...base, o: keys.o, u: keys.u }, fileKey: keys.fileKey };
  }
  const fileKey = random(32);
  const keys = await createModernKeys(
    fileKey,
    modernPasswordBytes(user, options),
    modernPasswordBytes(options.ownerPassword, options),
    base.permissionBits,
    base.encryptMetadata,
    random
  );
  return { entries: { ...base, ...keys }, fileKey };
}

/** The encryption dictionary for these entries. */
export function buildEncryptionDict(context: PdfContext, entries: EncryptionEntries): PdfDict {
  const modern = entries.revision >= 5;
  const dict = context.obj({
    Filter: 'Standard',
    V: entries.version,
    R: entries.revision,
    Length: entries.keyBytes * 8,
    CF: {
      [FILTER_NAME]: {
        Type: 'CryptFilter',
        CFM: modern ? 'AESV3' : 'AESV2',
        AuthEvent: 'DocOpen',
        Length: entries.keyBytes,
      },
    },
    StmF: FILTER_NAME,
    StrF: FILTER_NAME,
    O: PdfHexString.fromBytes(entries.o),
    U: PdfHexString.fromBytes(entries.u),
    P: entries.permissionBits,
    EncryptMetadata: entries.encryptMetadata,
  });
  if (modern) {
    dict.set('OE', PdfHexString.fromBytes(entries.oe));
    dict.set('UE', PdfHexString.fromBytes(entries.ue));
    dict.set('Perms', PdfHexString.fromBytes(entries.perms));
  }
  return dict;
}
