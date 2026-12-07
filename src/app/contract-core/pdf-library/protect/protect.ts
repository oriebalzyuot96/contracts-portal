/**
 * Password protection on save, and its removal. A file is protected by rewriting it with every
 * string and stream encrypted under a fresh random key (AES-256, or AES-128 for old readers);
 * the passwords only wrap that key. Removing protection needs the owner password unless the
 * caller accepts the user password too.
 */
import type { PdfContext } from '../context';
import type { PdfDocument } from '../document';
import { SaveMode } from '../enums/save-mode.enum';
import { PdfParseError } from '../errors';
import { loadContext } from '../loader';
import { PdfArray, PdfDict, PdfHexString, PdfRef } from '../objects';
import { randomBytes } from '../security/ciphers';
import { writeFull } from '../writer';
import { PasswordRole } from '../enums/protect-password-role.enum';
import { ProtectErrorCode } from '../enums/protect-error-code.enum';
import { ProtectionAlgorithm } from '../enums/protection-algorithm.enum';
import {
  authenticate,
  buildEncryptionDict,
  createEncryption,
  documentId,
  readEncryptionEntries,
} from './encryption-dict';
import { PdfProtectError } from './errors';
import { PROTECT_LIMITS } from '../constants/protect.constants';
import { verifyPerms } from './modern-keys';
import { ObjectCipher, ObjectDecipher } from './object-cipher';
import { permissionBits, permissionsFromBits } from './permissions';
import { ALL_PERMISSIONS } from '../constants/protect-2.constants';
import type {
  Authentication,
  EncryptionEntries,
  ProtectionInfo,
  ProtectOptions,
  RandomSource,
  UnprotectOptions,
} from '../types/protect.types';
import type { Opened } from '../models/protect-opened.model';

const ID_BYTES = 16;
/** Adobe's extension level for AES-256 in a file whose header says 1.7. */
const AES256_EXTENSION_LEVEL = 8;

function toBytes(input: Uint8Array | ArrayBuffer): Uint8Array {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > PROTECT_LIMITS.maxFileBytes)
    throw new PdfProtectError(ProtectErrorCode.InputTooLarge, 'The file is too large');
  return bytes;
}

function catalogOf(context: PdfContext): PdfDict {
  const catalog = context.lookupMaybe(context.trailerInfo.Root, PdfDict);
  if (!catalog) throw new PdfParseError('The document has no catalog');
  return catalog;
}

function isSigned(catalog: PdfDict): boolean {
  const flags = catalog.lookupMaybe('AcroForm', PdfDict)?.number('SigFlags') ?? 0;
  return (flags & 1) === 1 || catalog.lookupMaybe('Perms', PdfDict) !== undefined;
}

/** Makes the trailer /ID a direct array of two strings, keeping the file's own when it has one. */
function ensureDocumentId(context: PdfContext, random: RandomSource): Uint8Array {
  const existing = context.lookupMaybe(context.trailerInfo.ID, PdfArray);
  let first = documentId(context);
  if (first.length === 0) first = random(ID_BYTES);
  const secondObject = existing ? context.lookup(existing.get(1)) : undefined;
  const second = secondObject instanceof PdfHexString ? secondObject.bytes : first;
  context.trailerInfo.ID = new PdfArray(context, [
    PdfHexString.fromBytes(first),
    PdfHexString.fromBytes(second.length ? second : first),
  ]);
  return first;
}

function headerVersion(
  reported: string,
  modern: boolean,
  catalog: PdfDict,
  context: PdfContext
): string {
  const version = reported > '1.7' ? reported : '1.7';
  if (modern && version < '2.0' && !catalog.has('Extensions'))
    catalog.set(
      'Extensions',
      context.obj({ ADBE: { BaseVersion: '1.7', ExtensionLevel: AES256_EXTENSION_LEVEL } })
    );
  return version;
}

/** {@link protectPdf} with the source of randomness given; tests pass a fixed one. */
export async function protectPdfWith(
  input: Uint8Array | ArrayBuffer,
  options: ProtectOptions,
  random: RandomSource
): Promise<Uint8Array> {
  const { context, report } = await loadContext(toBytes(input));
  if (context.trailerInfo.Encrypt !== undefined)
    throw new PdfProtectError(
      ProtectErrorCode.AlreadyProtected,
      'The document is already protected; remove its protection first'
    );
  const catalog = catalogOf(context);
  if (isSigned(catalog) && !options.allowSigned)
    throw new PdfProtectError(
      ProtectErrorCode.SignedDocument,
      'Protecting a signed document rewrites it and invalidates its signatures'
    );
  const id = ensureDocumentId(context, random);
  const { entries, fileKey } = await createEncryption(options, id, random);
  const version = headerVersion(report.version, entries.revision >= 5, catalog, context);
  const encryptRef = context.register(buildEncryptionDict(context, entries));
  context.trailerInfo.Encrypt = encryptRef;
  const cipher = new ObjectCipher({
    fileKey,
    aes: true,
    encryptMetadata: entries.encryptMetadata,
    encryptObjectNumber: encryptRef.objectNumber,
    random,
  });
  return writeFull(context, { version, dedupe: false }, cipher);
}

/**
 * Protects a PDF with an owner password and, optionally, a user password and permissions.
 * Keys and IVs come from `crypto.getRandomValues`. Throws a {@link PdfProtectError} when the
 * file is already protected, is signed (unless `allowSigned`), or a password is not usable.
 */
export function protectPdf(
  input: Uint8Array | ArrayBuffer,
  options: ProtectOptions
): Promise<Uint8Array> {
  return protectPdfWith(input, options, randomBytes);
}

/** Saves a document and protects the result; the document itself stays as it was. */
export async function protectDocument(
  document: PdfDocument,
  options: ProtectOptions
): Promise<Uint8Array> {
  if (document.isEncrypted)
    throw new PdfProtectError(
      ProtectErrorCode.AlreadyProtected,
      'The document is already protected; remove its protection first'
    );
  return protectPdf(await document.save({ mode: SaveMode.Full }), options);
}

function algorithmOf(entries: EncryptionEntries): ProtectionAlgorithm | undefined {
  if (!entries.aes) return undefined;
  return entries.keyBytes === 32 ? ProtectionAlgorithm.Aes256 : ProtectionAlgorithm.Aes128;
}
/** Reads a file and, when it is protected, unlocks its objects with the password. */
async function open(input: Uint8Array | ArrayBuffer, password: string): Promise<Opened> {
  let entries: EncryptionEntries | null = null;
  let authentication: Authentication | null = null;
  let failure: unknown;
  const { context, report } = await loadContext(toBytes(input), async ctx => {
    try {
      entries = readEncryptionEntries(ctx);
      if (!entries) return;
      authentication = await authenticate(entries, password);
      if (!authentication) return;
      const encrypt = ctx.trailerInfo.Encrypt;
      ctx.decryptor = new ObjectDecipher({
        fileKey: authentication.fileKey,
        aes: entries.aes,
        encryptMetadata: entries.encryptMetadata,
        encryptObjectNumber: encrypt instanceof PdfRef ? encrypt.objectNumber : -1,
        random: randomBytes,
      });
    } catch (error) {
      failure = error;
    }
  });
  if (failure !== undefined) throw failure;
  return { context, version: report.version, entries, authentication };
}

/** What protects a file, and what the given password (empty by default) is to it. */
export async function inspectProtection(
  input: Uint8Array | ArrayBuffer,
  password = ''
): Promise<ProtectionInfo> {
  const { entries, authentication } = await open(input, password);
  if (!entries)
    return {
      encrypted: false,
      version: 0,
      revision: 0,
      keyBits: 0,
      permissions: [...ALL_PERMISSIONS],
      permissionBits: permissionBits(),
      encryptMetadata: false,
      role: null,
    };
  const info: ProtectionInfo = {
    encrypted: true,
    algorithm: algorithmOf(entries),
    version: entries.version,
    revision: entries.revision,
    keyBits: entries.keyBytes * 8,
    permissions: permissionsFromBits(entries.permissionBits),
    permissionBits: entries.permissionBits,
    encryptMetadata: entries.encryptMetadata,
    role: authentication?.role ?? null,
  };
  if (authentication && entries.revision === 6)
    info.permissionsVerified = await verifyPerms(entries, authentication.fileKey);
  return info;
}

/**
 * Removes a file's protection, given its owner password (or its user password, with
 * `allowUserPassword`). The file is rewritten, so signatures over the protected bytes no longer
 * verify.
 */
export async function unprotectPdf(
  input: Uint8Array | ArrayBuffer,
  password: string,
  options: UnprotectOptions = {}
): Promise<Uint8Array> {
  const { context, version, entries, authentication } = await open(input, password);
  if (!entries)
    throw new PdfProtectError(ProtectErrorCode.NotProtected, 'The document is not protected');
  if (!authentication)
    throw new PdfProtectError(ProtectErrorCode.WrongPassword, 'The password is not correct');
  if (authentication.role !== PasswordRole.Owner && !options.allowUserPassword)
    throw new PdfProtectError(
      ProtectErrorCode.OwnerPasswordRequired,
      'Removing protection needs the owner password'
    );
  catalogOf(context);
  context.trailerInfo.Encrypt = undefined;
  return writeFull(context, { version: version > '1.7' ? version : '1.7', dedupe: false });
}
