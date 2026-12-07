/**
 * The Document Security Store (ISO 32000-2 12.8.4.3, ETSI EN 319 142-1): certificates, OCSP
 * responses and CRLs embedded for long-term validation, document-wide and per signature (VRI,
 * keyed by the SHA-1 of the signature value). Writing appends an incremental update, so existing
 * signatures stay intact. Nothing here fetches or validates the data; the backend supplies it.
 */
import { PdfDocument } from '../document';
import { SaveMode } from '../enums/save-mode.enum';
import { decodeStream } from '../filters/decode';
import { PdfArray, PdfDict, PdfHexString, PdfName, PdfRef, PdfStream, PdfString } from '../objects';
import { sameBytes, toHex } from '../signatures/der';
import { digest } from '../signatures/digest';
import { HashName } from '../enums/signatures-hash-name.enum';
import { isSingleSequence } from './der-helpers';
import { LtvErrorCode } from '../enums/ltv-error-code.enum';
import { PdfLtvError } from './ltv.errors';
import { LTV_LIMITS } from '../constants/ltv.constants';
import type {
  DocumentSecurityStore,
  DssWriteInput,
  DssWriteResult,
  ValidationData,
  VriEntry,
} from '../types/ltv.types';
import type { StreamItem } from '../models/ltv-stream-item.model';

const GLOBAL_KEYS = { certs: 'Certs', ocsps: 'OCSPs', crls: 'CRLs' } as const;
const VRI_KEYS = { certs: 'Cert', ocsps: 'OCSP', crls: 'CRL' } as const;
type Kind = keyof typeof GLOBAL_KEYS;
const KINDS: readonly Kind[] = ['certs', 'ocsps', 'crls'];

const capFor = (kind: Kind): number =>
  kind === 'crls' ? LTV_LIMITS.maxCrlBytes : LTV_LIMITS.maxItemBytes;

/** The VRI key of a signature: uppercase hex SHA-1 of its /Contents bytes as stored. */
export async function vriKey(signatureContents: Uint8Array): Promise<string> {
  return toHex(await digest(HashName.Sha1, [signatureContents])).toUpperCase();
}
class Reader {
  unreadable = 0;

  constructor(private readonly doc: PdfDocument) {}

  streams(dict: PdfDict, key: string, kind: Kind): StreamItem[] {
    const array = dict.lookupMaybe(key, PdfArray);
    if (!array) return [];
    const out: StreamItem[] = [];
    const count = Math.min(array.size(), LTV_LIMITS.maxDssItems);
    this.unreadable += array.size() - count;
    for (let i = 0; i < count; i++) {
      const raw = array.get(i);
      const bytes = this.bytes(this.doc.context.lookupMaybe(raw, PdfStream), capFor(kind));
      if (bytes) out.push({ bytes, ref: raw instanceof PdfRef ? raw : undefined });
      else this.unreadable++;
    }
    return out;
  }

  bytes(stream: PdfStream | undefined, cap: number): Uint8Array | undefined {
    if (!stream) return undefined;
    try {
      const bytes = decodeStream(stream, cap);
      return bytes.length <= cap ? bytes : undefined;
    } catch {
      return undefined;
    }
  }
}

function dssDict(doc: PdfDocument): PdfDict | undefined {
  try {
    return doc.catalog.lookupMaybe('DSS', PdfDict);
  } catch {
    return undefined;
  }
}

/** The document's DSS; undefined when it has none. Unreadable entries are counted, not thrown. */
export function readDss(doc: PdfDocument): DocumentSecurityStore | undefined {
  const dss = dssDict(doc);
  if (!dss) return undefined;
  const reader = new Reader(doc);
  const only = (items: StreamItem[]) => items.map(item => item.bytes);
  const vri: VriEntry[] = [];
  const vriDict = dss.lookupMaybe('VRI', PdfDict);
  if (vriDict) {
    const entries = vriDict.entries();
    reader.unreadable += Math.max(0, entries.length - LTV_LIMITS.maxVriEntries);
    for (const [name, value] of entries.slice(0, LTV_LIMITS.maxVriEntries)) {
      const entry = doc.context.lookupMaybe(value, PdfDict);
      if (!entry) {
        reader.unreadable++;
        continue;
      }
      const created = entry.lookupMaybe('TU', PdfString) ?? entry.lookupMaybe('TU', PdfHexString);
      vri.push({
        key: name.value.toUpperCase(),
        certs: only(reader.streams(entry, VRI_KEYS.certs, 'certs')),
        ocsps: only(reader.streams(entry, VRI_KEYS.ocsps, 'ocsps')),
        crls: only(reader.streams(entry, VRI_KEYS.crls, 'crls')),
        createdAt: created?.decodeDate(),
        timestamp: reader.bytes(entry.lookupMaybe('TS', PdfStream), LTV_LIMITS.maxItemBytes),
      });
    }
  }
  return {
    certs: only(reader.streams(dss, GLOBAL_KEYS.certs, 'certs')),
    ocsps: only(reader.streams(dss, GLOBAL_KEYS.ocsps, 'ocsps')),
    crls: only(reader.streams(dss, GLOBAL_KEYS.crls, 'crls')),
    vri,
    unreadable: reader.unreadable,
  };
}

function validate(data: DssWriteInput): void {
  let total = 0;
  let count = 0;
  const check = (set: ValidationData) => {
    for (const kind of KINDS) {
      for (const item of set[kind] ?? []) {
        total += item.length;
        count++;
        if (item.length > capFor(kind) || !isSingleSequence(item)) {
          throw new PdfLtvError(
            LtvErrorCode.InvalidDer,
            `A ${GLOBAL_KEYS[kind]} entry is not a single DER structure`
          );
        }
      }
    }
  };
  check(data);
  for (const signature of data.signatures ?? []) {
    if (!signature.vriKey && !signature.signatureContents) {
      throw new PdfLtvError(
        LtvErrorCode.InvalidDer,
        'Validation data for a signature needs its key or its contents'
      );
    }
    if (signature.vriKey && !/^[0-9a-fA-F]{40}$/.test(signature.vriKey)) {
      throw new PdfLtvError(LtvErrorCode.InvalidDer, 'A VRI key is forty hexadecimal digits');
    }
    check(signature);
  }
  const tooMany =
    count > LTV_LIMITS.maxDssItems || (data.signatures?.length ?? 0) > LTV_LIMITS.maxVriEntries;
  if (total > LTV_LIMITS.maxWriteBytes || tooMany) {
    throw new PdfLtvError(LtvErrorCode.TooMuchData, 'Too much validation data for one update');
  }
}

/** The streams of one kind already in the store, so the same bytes are stored once. */
class Pool {
  readonly #items: StreamItem[] = [];
  added = 0;

  constructor(
    private readonly doc: PdfDocument,
    private readonly array: PdfArray,
    existing: readonly StreamItem[]
  ) {
    this.#items.push(...existing.filter(item => item.ref));
  }

  ref(bytes: Uint8Array): PdfRef {
    const found = this.#items.find(item => sameBytes(item.bytes, bytes));
    if (found?.ref) return found.ref;
    const context = this.doc.context;
    const ref = context.register(context.flateStream(bytes));
    this.#items.push({ bytes, ref });
    this.array.push(ref);
    this.added++;
    return ref;
  }
}

function ensureArray(doc: PdfDocument, dict: PdfDict, key: string): PdfArray {
  const existing = dict.lookupMaybe(key, PdfArray);
  if (existing) return existing;
  const created = doc.context.obj([]);
  dict.set(key, created);
  return created;
}

function declareExtension(doc: PdfDocument): void {
  if ((doc.loadReport?.version ?? '1.7') >= '2.0') return;
  const catalog = doc.catalog;
  const extensions = catalog.lookupMaybe('Extensions', PdfDict);
  if (extensions?.has('ADBE')) return;
  const adbe = doc.context.obj({ BaseVersion: '1.7', ExtensionLevel: 5 });
  if (extensions) extensions.set('ADBE', adbe);
  else catalog.set('Extensions', doc.context.obj({ ADBE: adbe }));
}

function hasRef(array: PdfArray, ref: PdfRef): boolean {
  for (let i = 0; i < array.size(); i++) {
    const item = array.get(i);
    if (item instanceof PdfRef && item.objectNumber === ref.objectNumber) return true;
  }
  return false;
}

async function open(input: Uint8Array | PdfDocument): Promise<PdfDocument> {
  const doc =
    input instanceof PdfDocument ? input : await PdfDocument.load(input, { updateMetadata: false });
  if (doc.isEncrypted && !doc.security) {
    throw new PdfLtvError(
      LtvErrorCode.Encrypted,
      'The document must be unlocked before validation data is added'
    );
  }
  if (!doc.canSaveIncrementally) {
    throw new PdfLtvError(
      LtvErrorCode.CannotAppend,
      'The file cannot be extended in place (new or with a damaged index)'
    );
  }
  return doc;
}

/**
 * Adds validation data to the DSS as an incremental update. Items already present are not
 * stored twice; per-signature items are also listed in the document-wide arrays, as PAdES asks.
 * Throws {@link PdfLtvError} for data that is not DER, exceeds the limits, or a file that
 * cannot be appended to.
 */
export async function addValidationData(
  input: Uint8Array | PdfDocument,
  data: DssWriteInput
): Promise<DssWriteResult> {
  validate(data);
  const doc = await open(input);
  const context = doc.context;
  const catalog = doc.catalog;
  const reader = new Reader(doc);
  let dss = dssDict(doc);
  const created = !dss;
  dss ??= context.obj({ Type: 'DSS' });
  const pools = {} as Record<Kind, Pool>;
  for (const kind of KINDS) {
    const array = ensureArray(doc, dss, GLOBAL_KEYS[kind]);
    pools[kind] = new Pool(doc, array, reader.streams(dss, GLOBAL_KEYS[kind], kind));
  }
  for (const kind of KINDS) for (const item of data[kind] ?? []) pools[kind].ref(item);

  const vriKeys: string[] = [];
  let vriChanged = false;
  for (const signature of data.signatures ?? []) {
    const key = (signature.vriKey ?? (await vriKey(signature.signatureContents!))).toUpperCase();
    let vri = dss.lookupMaybe('VRI', PdfDict);
    if (!vri) {
      vri = context.obj({});
      dss.set('VRI', vri);
    }
    let entry = vri.lookupMaybe(key, PdfDict);
    let touched = false;
    if (!entry) {
      entry = context.obj({ Type: 'VRI' });
      vri.set(PdfName.of(key), entry);
      touched = true;
    }
    for (const kind of KINDS) {
      const items = signature[kind] ?? [];
      if (!items.length) continue;
      const array = ensureArray(doc, entry, VRI_KEYS[kind]);
      for (const item of items) {
        const ref = pools[kind].ref(item);
        if (hasRef(array, ref)) continue;
        array.push(ref);
        touched = true;
      }
    }
    if (touched) {
      if (signature.createdAt) entry.set('TU', PdfString.fromDate(signature.createdAt));
      vriKeys.push(key);
      vriChanged = true;
    }
  }

  const added = KINDS.reduce((sum, kind) => sum + pools[kind].added, 0);
  const result = {
    certsAdded: pools.certs.added,
    ocspsAdded: pools.ocsps.added,
    crlsAdded: pools.crls.added,
    vriKeys,
  };
  for (const kind of KINDS) {
    if (dss.lookupMaybe(GLOBAL_KEYS[kind], PdfArray)?.size() === 0) dss.delete(GLOBAL_KEYS[kind]);
  }
  if (!added && !vriChanged) return { ...result, pdf: context.bytes, changed: false };
  if (created) catalog.set('DSS', context.register(dss));
  declareExtension(doc);
  for (const raw of [context.trailerInfo.Root, catalog.get('DSS')]) {
    if (raw instanceof PdfRef) context.markDirty(raw.objectNumber);
  }
  const pdf = await doc.save({ mode: SaveMode.Incremental, addDefaultPage: false });
  return { ...result, pdf, changed: true };
}
