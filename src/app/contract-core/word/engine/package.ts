import { DocxError, DocxErrorReason } from './errors';
import type JSZip from '../lib/jszip/jszip.min.js';
import { loadZip } from './zip';
import { CT_NS, parseXml, R_NS, REL_NS, serializeXml } from './xml';
import { crc32 } from './crc32';
import { DocImportWarning } from './doc/import-warning.enum';
import { repairContentTypes } from './content-types';
import { checkLimits, EntrySizes, partText, readPart, zipError } from './package-zip';
import { normalizeStrict } from './package-strict';
import { zipToBlob } from './zip-write';

export { ZIP_LIMITS } from './package-zip';

export interface Relationship {
  id: string;
  type: string;
  target: string;
  external: boolean;
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const DOCM_MIME = 'application/vnd.ms-word.document.macroEnabled.12';
const MAIN_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const CT_PATH = '[Content_Types].xml';
const ROOT_RELS = '_rels/.rels';
/** Parts that only make sense with macros: the VBA project and the customizations that call it. */
const MACRO_RELS = /\/(vbaProject|keyMapCustomizations|attachedToolbars)$/;

/** An OPC package: the zip container, its content types and relationship parts. */
export class DocxPackage {
  /**
   * A macro-enabled document (.docm). Its VBA project is never run; the parts stay as they were
   * read, byte for byte, unless the macros are removed.
   */
  macros = false;
  /** What opening had to repair in the package. */
  warnings: DocImportWarning[] = [];

  /**
   * Parsed [Content_Types].xml and relationship parts that the package edits in place. An entry
   * stays valid until its part is written or removed through this class; `dirty` holds the edited
   * ones that the zip does not have yet, and every read of the zip writes them first.
   */
  private editing = new Map<string, Promise<Document>>();
  private dirty = new Map<string, Document>();
  /** Relationships by rels part path; dropped whenever that part is written, removed or edited. */
  private relCache = new Map<string, Promise<Relationship[]>>();

  private constructor(
    private zip: JSZip,
    readonly mainPart: string
  ) {}

  static async open(data: ArrayBuffer | Uint8Array): Promise<DocxPackage> {
    const head = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (head.length < 4) throw new DocxError(DocxErrorReason.NotWord);
    if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) {
      throw new DocxError(DocxErrorReason.Protected);
    }
    let zip: JSZip;
    try {
      zip = await (await loadZip()).loadAsync(data);
    } catch (e) {
      throw zipError(e);
    }
    checkLimits(zip);
    const warnings: DocImportWarning[] = [];
    const source = {
      text: async (path: string) => {
        const f = zip.file(path);
        return f ? partText(f) : null;
      },
      rels: (part: string) => readRels(zip, part),
      resolve,
    };
    const types = await repairContentTypes(zip, source);
    if (types.rebuilt) warnings.push(DocImportWarning.ContentTypesRebuilt);
    const rootFile = zip.file(ROOT_RELS);
    const rootText = rootFile ? await partText(rootFile) : null;
    const strict = await normalizeStrict(zip, rootText);
    const root = strict ? await readRels(zip, '') : rootText === null ? [] : relationshipsOf(parseXml(rootText));
    const office = root.find(r => r.type.endsWith('/officeDocument'));
    const main = office ? resolve('', office.target) : 'word/document.xml';
    if (!zip.file(main)) throw new DocxError(DocxErrorReason.NotWord);
    const pkg = new DocxPackage(zip, main);
    pkg.warnings = warnings;
    if (types.doc && !strict) pkg.editing.set(CT_PATH, Promise.resolve(types.doc));
    pkg.macros =
      /macroEnabled/i.test(types.text) ||
      (await pkg.rels(main)).some(r => MACRO_RELS.test(r.type));
    return pkg;
  }

  has(path: string): boolean {
    return this.dirty.has(path) || !!this.zip.file(path);
  }

  paths(): string[] {
    this.flush();
    return Object.keys(this.zip.files).filter(p => !this.zip.files[p].dir);
  }

  async text(path: string): Promise<string | null> {
    this.flush(path);
    const f = this.zip.file(path);
    return f ? partText(f) : null;
  }

  async xml(path: string): Promise<Document | null> {
    const t = await this.text(path);
    return t === null ? null : parseXml(t);
  }

  async bytes(path: string): Promise<Uint8Array | null> {
    this.flush(path);
    const f = this.zip.file(path);
    return f ? readPart(f) : null;
  }

  async blob(path: string, type: string): Promise<Blob | null> {
    this.flush(path);
    const f = this.zip.file(path);
    if (!f) return null;
    return new Blob([(await readPart(f, true)) as Uint8Array<ArrayBuffer>], { type });
  }

  /**
   * Size and CRC-32 of a part's bytes: from the zip directory while the part is as it was read,
   * else computed. Null when there is no such part.
   */
  async checksum(path: string): Promise<{ size: number; crc: number } | null> {
    this.flush(path);
    const f = this.zip.file(path);
    if (!f) return null;
    const data = (f as unknown as EntrySizes)._data;
    if (
      data?.compressedContent !== undefined &&
      data.uncompressedSize !== undefined &&
      data.crc32 !== undefined
    )
      return { size: data.uncompressedSize, crc: data.crc32 >>> 0 };
    const bytes = await readPart(f, true);
    return { size: bytes.length, crc: crc32(bytes) };
  }

  rels(partPath: string): Promise<Relationship[]> {
    const path = relsPath(partPath);
    let list = this.relCache.get(path);
    if (!list) {
      const edited = this.editing.get(path);
      const f = edited ? null : this.zip.file(path);
      const read: Promise<Relationship[]> = edited
        ? edited.then(relationshipsOf)
        : f
          ? partText(f).then(t => relationshipsOf(parseXml(t)))
          : Promise.resolve([]);
      list = read;
      this.relCache.set(path, read);
      read.catch(() => {
        if (this.relCache.get(path) === read) this.relCache.delete(path);
      });
    }
    return list.then(all => all.map(r => ({ ...r })));
  }

  /** Resolves a relationship target against the part that owns it. */
  resolveTarget(partPath: string, target: string): string {
    return resolve(partPath, target);
  }

  writeBytes(path: string, data: ArrayBuffer) {
    this.forget(path);
    this.zip.file(path, data);
  }

  async setDefaultType(extension: string, contentType: string) {
    const doc = await this.edit(CT_PATH, null);
    const root = doc.documentElement;
    for (let e = root.firstElementChild; e; e = e.nextElementSibling)
      if (e.localName === 'Default' && e.getAttribute('Extension')?.toLowerCase() === extension)
        return;
    const d = doc.createElementNS(CT_NS, 'Default');
    d.setAttribute('Extension', extension);
    d.setAttribute('ContentType', contentType);
    root.insertBefore(d, root.firstChild);
    this.markDirty(CT_PATH, doc);
  }

  /** Stores a part's text, or its bytes when the caller has already encoded it as UTF-8. */
  write(path: string, data: string | Uint8Array) {
    this.forget(path);
    this.zip.file(path, data);
  }

  writeXml(path: string, doc: Document) {
    this.forget(path);
    this.zip.file(path, serializeXml(doc));
  }

  remove(path: string) {
    for (const map of [this.editing, this.dirty, this.relCache])
      for (const key of [...map.keys()])
        if (key === path || key.startsWith(path.endsWith('/') ? path : `${path}/`)) map.delete(key);
    this.zip.remove(path);
  }

  /** Adds a relationship unless one with the same type and target exists; returns its id. */
  async addRelationship(
    partPath: string,
    type: string,
    target: string,
    id?: string,
    external = false
  ): Promise<string> {
    const path = relsPath(partPath);
    const doc = await this.edit(path, `<Relationships xmlns="${REL_NS}"/>`);
    const root = doc.documentElement;
    const ids = new Set<string>();
    let count = 0;
    for (let r = root.firstElementChild; r; r = r.nextElementSibling) {
      if (r.getAttribute('Type') === type && r.getAttribute('Target') === target)
        return r.getAttribute('Id')!;
      const own = r.getAttribute('Id');
      if (own !== null) ids.add(own);
      count++;
    }
    let n = count + 1;
    while (ids.has(`rId${n}`)) n++;
    const newId = id ?? `rId${n}`;
    const rel = doc.createElementNS(REL_NS, 'Relationship');
    rel.setAttribute('Id', newId);
    rel.setAttribute('Type', type);
    rel.setAttribute('Target', target);
    if (external) rel.setAttribute('TargetMode', 'External');
    root.appendChild(rel);
    this.markDirty(path, doc);
    return newId;
  }

  /** Registers a content-type override for a part and makes sure the xml default exists. */
  async setContentType(partPath: string, contentType: string | null) {
    const doc = await this.edit(CT_PATH, null);
    const root = doc.documentElement;
    const name = '/' + partPath;
    let xmlDefault = false;
    let listed = false;
    for (let e = root.firstElementChild; e; e = e.nextElementSibling) {
      if (e.localName === 'Default' && e.getAttribute('Extension') === 'xml') xmlDefault = true;
      if (e.getAttribute('PartName') === name) listed = true;
    }
    if (!xmlDefault) {
      const d = doc.createElementNS(CT_NS, 'Default');
      d.setAttribute('Extension', 'xml');
      d.setAttribute('ContentType', 'application/xml');
      root.insertBefore(d, root.firstChild);
    }
    if (contentType && !listed) {
      const o = doc.createElementNS(CT_NS, 'Override');
      o.setAttribute('PartName', name);
      o.setAttribute('ContentType', contentType);
      root.appendChild(o);
    }
    this.markDirty(CT_PATH, doc);
  }

  async toBlob(): Promise<Blob> {
    this.flush();
    return zipToBlob(this.zip, this.macros ? DOCM_MIME : DOCX_MIME);
  }

  /** Turns a .docm into a .docx: the VBA project, its data, their relationships and types go. */
  async removeMacros() {
    const rels = await this.rels(this.mainPart);
    const gone = new Set<string>();
    for (const r of rels.filter(x => MACRO_RELS.test(x.type) && !x.external)) {
      const path = this.resolveTarget(this.mainPart, r.target);
      for (const sub of await this.rels(path))
        if (!sub.external) gone.add(this.resolveTarget(path, sub.target));
      gone.add(path);
      this.remove(relsPath(path));
    }
    for (const path of gone) this.remove(path);
    const relDoc = await this.xml(relsPath(this.mainPart));
    if (relDoc) {
      for (const r of Array.from(relDoc.documentElement.children))
        if (MACRO_RELS.test(r.getAttribute('Type') ?? '')) r.remove();
      this.writeXml(relsPath(this.mainPart), relDoc);
    }
    const types = (await this.xml(CT_PATH))!;
    const stillBin = this.paths().some(p => p.toLowerCase().endsWith('.bin'));
    for (const e of Array.from(types.documentElement.children)) {
      const part = e.getAttribute('PartName')?.slice(1);
      const type = e.getAttribute('ContentType') ?? '';
      if (part && gone.has(part)) e.remove();
      else if (part === this.mainPart && /macroEnabled/i.test(type))
        e.setAttribute('ContentType', MAIN_CT);
      else if (
        !stillBin &&
        e.getAttribute('Extension')?.toLowerCase() === 'bin' &&
        /vbaProject/i.test(type)
      )
        e.remove();
    }
    this.writeXml(CT_PATH, types);
    this.macros = false;
  }

  /** The parsed part to edit in place; `empty` stands in for a missing part, else a missing part throws. */
  private edit(path: string, empty: string | null): Promise<Document> {
    const known = this.editing.get(path);
    if (known) return known;
    const f = this.zip.file(path);
    const doc = (f ? partText(f) : Promise.resolve(empty)).then(t => {
      if (t === null) throw new DocxError(DocxErrorReason.Damaged, `${path} is missing`);
      return parseXml(t);
    });
    this.editing.set(path, doc);
    doc.catch(() => {
      if (this.editing.get(path) === doc) this.editing.delete(path);
    });
    return doc;
  }

  private markDirty(path: string, doc: Document) {
    if (this.editing.has(path)) this.dirty.set(path, doc);
    this.relCache.delete(path);
  }

  /** Writes edited parts into the zip: one part, or all of them. */
  private flush(path?: string) {
    if (!this.dirty.size) return;
    for (const [p, doc] of this.dirty) {
      if (path !== undefined && p !== path) continue;
      this.zip.file(p, serializeXml(doc));
      this.dirty.delete(p);
    }
  }

  private forget(path: string) {
    this.editing.delete(path);
    this.dirty.delete(path);
    this.relCache.delete(path);
  }
}

export { R_NS };

function relsPath(part: string): string {
  if (!part) return ROOT_RELS;
  const i = part.lastIndexOf('/');
  return `${part.slice(0, i + 1)}_rels/${part.slice(i + 1)}.rels`;
}

function relationshipsOf(doc: Document): Relationship[] {
  const out: Relationship[] = [];
  for (let r = doc.documentElement.firstElementChild; r; r = r.nextElementSibling)
    out.push({
      id: r.getAttribute('Id') ?? '',
      type: r.getAttribute('Type') ?? '',
      target: r.getAttribute('Target') ?? '',
      external: r.getAttribute('TargetMode') === 'External',
    });
  return out;
}

async function readRels(zip: JSZip, part: string): Promise<Relationship[]> {
  const f = zip.file(relsPath(part));
  if (!f) return [];
  return relationshipsOf(parseXml(await partText(f)));
}

function resolve(part: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const base = part.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') base.pop();
    else if (seg !== '.') base.push(seg);
  }
  return base.join('/');
}
