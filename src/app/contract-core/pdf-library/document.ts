/**
 * A PDF document: open (tolerant of damage), read and change its pages, copy pages between
 * documents, embed fonts and images, set metadata, and save as a full rewrite or as an
 * incremental update that leaves the original bytes (and any signatures over them) untouched.
 */
import { attachFile } from './attachments';
import { PdfContext } from './context';
import { infoDate, infoDict, infoText, setInfoDate, setInfoText, stampMetadata } from './document-info';
import { DEFAULT_PRODUCER } from './constants/document-info.constants';
import type {
  AttachmentOptions,
  EmbedFontOptions,
  LoadOptions,
  SaveOptions,
} from './types/document.types';
import { SaveMode } from './enums/save-mode.enum';
import { PdfEncryptedError } from './errors';
import { StandardFont } from './fonts/standard-font';
import type { TrueTypeFont } from './fonts/truetype';
import { StandardFontMetrics } from './fonts/standard-fonts';
import { StandardFontName } from './enums/fonts-standard-font-name.enum';
import { embedJpgImage, embedPngImage } from './images/embed-images';
import { loadContext, type LoadReport } from './loader';
import { PdfArray, PdfDict, PdfHexString, PdfString, type PdfRef } from './objects';
import { randomBytes } from './security/ciphers';
import { PdfImage, PdfPage, type PageHost, type PdfFont } from './page';
import { copyForeignPages, hasSignatures, mergeFormFields } from './page-copy';
import { clonePage, detachPages, inspectPageTree, writePageTree } from './page-tree';
import type { PageTreeRepair } from './types/page-tree.types';
import { parseObject } from './parser';
import {
  assertSignedContentKept,
  incrementalChanges,
  outputVersion,
  refreshDocumentId,
  requestedSaveMode,
} from './document-save';
import { createSecurity, openSecurity, type SecurityHandler } from './security/security-handler';
import type { EncryptOptions } from './types/security.types';
import { writeFull, writeIncremental, type ObjectEncryptor } from './writer';

const A4: [number, number] = [595.28, 841.89];
/** Share of the file's objects an `auto` save may append before it rewrites instead. */
const INCREMENTAL_SHARE = 0.25;

export class PdfDocument implements PageHost {
  readonly context: PdfContext;
  /** How the file was read: header, index sections, repairs. Null for a new document. */
  readonly loadReport: LoadReport | null;
  #security: SecurityHandler | null;
  #pages: PdfPage[] | null = null;
  #pageTreeChanged = false;
  /** How the file's page tree differs from what it declares; null when it agrees. */
  #treeRepair: PageTreeRepair | null = null;
  /** A document made by {@link create} whose page list was never changed. */
  #pristine = false;
  #wrappers: [PdfRef, PdfRef] | null = null;
  readonly #copyMemos = new WeakMap<PdfContext, Map<number, PdfRef>>();
  readonly #fonts = new Map<string, PdfFont>();
  readonly #pageObjects = new Map<number, PdfPage>();
  /** Pages taken out of the document; a full save drops them and every link to them. */
  readonly #removed = new Set<PdfPage>();

  private constructor(
    context: PdfContext,
    report: LoadReport | null,
    security: SecurityHandler | null
  ) {
    this.context = context;
    this.loadReport = report;
    this.#security = security;
  }

  /** Opens a PDF. Damaged files are repaired where possible; see `repairs`. */
  static async load(
    input: Uint8Array | ArrayBuffer,
    options: LoadOptions = {}
  ): Promise<PdfDocument> {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    let security: SecurityHandler | null = null;
    let locked = false;
    const { context, report } = await loadContext(bytes, async ctx => {
      if (!ctx.trailerInfo.Encrypt) return;
      security = await openSecurity(ctx, options.password ?? '');
      if (security) ctx.decryptor = security;
      else locked = true;
    });
    if (locked && !options.ignoreEncryption) throw new PdfEncryptedError();
    const doc = new PdfDocument(context, report, security);
    if (options.updateMetadata ?? true) stampMetadata(context);
    return doc;
  }

  static async create(options: { updateMetadata?: boolean } = {}): Promise<PdfDocument> {
    const context = new PdfContext();
    const pagesRef = context.register(context.obj({ Type: 'Pages', Kids: [], Count: 0 }));
    context.trailerInfo.Root = context.register(context.obj({ Type: 'Catalog', Pages: pagesRef }));
    const id = PdfHexString.fromBytes(randomBytes(16));
    context.trailerInfo.ID = new PdfArray(context, [id, id]);
    const doc = new PdfDocument(context, null, null);
    doc.#pages = [];
    doc.#pristine = true;
    if (options.updateMetadata ?? true) stampMetadata(context);
    return doc;
  }

  /** Repairs made while opening the file (empty for an intact file). */
  get repairs(): readonly string[] {
    return [...new Set(this.context.repairs)];
  }

  /** The security handler when the file is encrypted and was unlocked (or encrypted here). */
  get security(): SecurityHandler | null {
    return this.#security;
  }

  /** Encrypts the document on its next save (AES-256 by default); throws when it already is. */
  async encrypt(options: EncryptOptions): Promise<void> {
    if (this.isEncrypted) throw new Error('The document is already encrypted');
    this.#security = await createSecurity(this.context, options);
  }

  /** Whether the file is encrypted and could not be decrypted (opened with ignoreEncryption). */
  get isLocked(): boolean {
    return this.isEncrypted && !this.#security;
  }

  #assertWritable(): void {
    if (this.isLocked) throw new PdfEncryptedError();
  }

  /** Whether the file is encrypted (decrypted or not). */
  get isEncrypted(): boolean {
    return this.context.trailerInfo.Encrypt !== undefined;
  }

  get catalog(): PdfDict {
    return this.context.lookup(this.context.trailerInfo.Root, PdfDict);
  }

  // ---- pages --------------------------------------------------------------------------------

  #pageObject(ref: PdfRef, node: PdfDict): PdfPage {
    let page = this.#pageObjects.get(ref.objectNumber);
    if (!page || page.node !== node) {
      page = new PdfPage(ref, node, this);
      this.#pageObjects.set(ref.objectNumber, page);
    }
    return page;
  }

  #list(): PdfPage[] {
    if (!this.#pages) {
      const { pages, repair } = inspectPageTree(this.context, this.catalog.get('Pages'));
      this.#pages = pages.map(({ ref, node }) => this.#pageObject(ref, node));
      this.#treeRepair = repair;
    }
    return this.#pages;
  }

  /**
   * How the file's page tree differs from what it declares, with the pages lost; null when it
   * agrees. Saving rewrites it from the readable pages (a signed file's update keeps it).
   */
  get pageTreeRepair(): PageTreeRepair | null {
    this.#list();
    return this.#treeRepair;
  }

  getPages(): PdfPage[] {
    return this.#list().slice();
  }

  getPageCount(): number {
    return this.#list().length;
  }

  getPage(index: number): PdfPage {
    const page = this.#list()[index];
    if (!page)
      throw new RangeError(
        `Page ${index} does not exist (the document has ${this.#list().length})`
      );
    return page;
  }

  getPageIndices(): number[] {
    return Array.from({ length: this.getPageCount() }, (_, i) => i);
  }

  addPage(page?: PdfPage | [number, number]): PdfPage {
    return this.insertPage(this.getPageCount(), page);
  }

  insertPage(index: number, page?: PdfPage | [number, number]): PdfPage {
    const list = this.#list();
    if (index < 0 || index > list.length)
      throw new RangeError(`Cannot insert a page at ${index} (the document has ${list.length})`);
    const target = page instanceof PdfPage ? page : this.#newPage(page ?? A4);
    if (target.context !== this.context)
      throw new Error('The page belongs to another document; copy it with copyPages first');
    list.splice(index, 0, target);
    this.#removed.delete(target);
    this.#pageTreeChanged = true;
    this.#pristine = false;
    return target;
  }

  removePage(index: number): void {
    const list = this.#list();
    if (index < 0 || index >= list.length)
      throw new RangeError(`Page ${index} does not exist (the document has ${list.length})`);
    const [removed] = list.splice(index, 1);
    if (!list.includes(removed)) this.#removed.add(removed);
    this.#pageTreeChanged = true;
    this.#pristine = false;
  }

  /** Moves a page to a new index (its final position). */
  movePage(from: number, to: number): void {
    const page = this.getPage(from);
    this.removePage(from);
    this.insertPage(to, page);
  }

  /** Copies pages of `source` (this document or another; see page-copy.ts) for addPage/insertPage. */
  async copyPages(source: PdfDocument, indices: readonly number[]): Promise<PdfPage[]> {
    source.#assertWritable();
    this.#assertWritable();
    this.#pristine = false;
    const pages = indices.map(i => source.getPage(i));
    if (source === this) {
      return pages.map(page => {
        const { ref, node } = clonePage(this.context, page);
        return this.#pageObject(ref, node);
      });
    }
    let memo = this.#copyMemos.get(source.context);
    if (!memo) {
      memo = new Map();
      this.#copyMemos.set(source.context, memo);
    }
    const copies = await copyForeignPages(source.context, this.context, memo, pages);
    mergeFormFields(
      source.context,
      this.context,
      memo,
      source.catalog,
      this.catalog,
      copies.map(c => c.node)
    );
    return copies.map(({ ref, node }) => this.#pageObject(ref, node));
  }

  graphicsStateWrappers(): [PdfRef, PdfRef] {
    this.#wrappers ??= [
      this.context.register(this.context.stream('q\n')),
      this.context.register(this.context.stream('\nQ\n')),
    ];
    return this.#wrappers;
  }

  defaultFont(): PdfFont {
    return this.embedStandardFont(StandardFontName.Helvetica);
  }

  /** Writes pending drawing into the pages' content streams (saving does this too). */
  async flush(): Promise<void> {
    for (const page of this.#pageObjects.values()) page.flushDrawing();
    for (const font of this.#fonts.values()) if (isFinalizable(font)) font.finalize();
  }

  // ---- fonts and images ---------------------------------------------------------------------

  /** Embeds one of the 14 standard fonts (once per document). */
  async embedFont(name: StandardFontName | `${StandardFontName}`): Promise<StandardFont>;
  async embedFont(
    bytes: Uint8Array | ArrayBuffer,
    options?: EmbedFontOptions
  ): Promise<TrueTypeFont>;
  async embedFont(
    font: StandardFontName | `${StandardFontName}` | Uint8Array | ArrayBuffer,
    options: EmbedFontOptions = {}
  ): Promise<StandardFont | TrueTypeFont> {
    if (typeof font === 'string') return this.embedStandardFont(font as StandardFontName);
    this.#assertWritable();
    const bytes = font instanceof Uint8Array ? font : new Uint8Array(font);
    const truetype = await import('./fonts/truetype');
    const key = truetype.fontCacheKey(bytes, options);
    const known = this.#fonts.get(key);
    if (known instanceof truetype.TrueTypeFont) return known;
    const embedded = truetype.TrueTypeFont.embed(this, bytes, options);
    this.#fonts.set(key, embedded);
    return embedded;
  }

  embedStandardFont(name: StandardFontName): StandardFont {
    const existing = this.#fonts.get(name);
    if (existing instanceof StandardFont) return existing;
    const symbolic = name === StandardFontName.Symbol || name === StandardFontName.ZapfDingbats;
    const ref = this.context.register(
      this.context.obj({
        Type: 'Font',
        Subtype: 'Type1',
        BaseFont: name,
        Encoding: symbolic ? undefined : 'WinAnsiEncoding',
      })
    );
    const font = new StandardFont(name, ref, StandardFontMetrics.of(name));
    this.#fonts.set(name, font);
    return font;
  }

  /** Registers a font made elsewhere (a subset TrueType font) under a key, so it is embedded once. */
  rememberFont(key: string, font: PdfFont): void {
    this.#fonts.set(key, font);
  }

  knownFont(key: string): PdfFont | undefined {
    return this.#fonts.get(key);
  }

  embedPng(input: Uint8Array | ArrayBuffer | string): Promise<PdfImage> {
    return embedPngImage(this.context, input);
  }

  embedJpg(input: Uint8Array | ArrayBuffer | string): Promise<PdfImage> {
    return embedJpgImage(this.context, input);
  }

  // ---- metadata and attachments -------------------------------------------------------------

  getInfoDict(): PdfDict {
    return infoDict(this.context);
  }

  setTitle(title: string, options: { showInWindowTitleBar?: boolean } = {}): void {
    setInfoText(this.context, 'Title', title);
    if (options.showInWindowTitleBar) {
      const prefs = this.catalog.lookupMaybe('ViewerPreferences', PdfDict) ?? this.context.obj({});
      prefs.set('DisplayDocTitle', this.context.obj(true));
      this.catalog.set('ViewerPreferences', prefs);
    }
  }

  setAuthor(author: string): void {
    setInfoText(this.context, 'Author', author);
  }

  setSubject(subject: string): void {
    setInfoText(this.context, 'Subject', subject);
  }

  setKeywords(keywords: readonly string[]): void {
    setInfoText(this.context, 'Keywords', keywords.join(' '));
  }

  setCreator(creator: string): void {
    setInfoText(this.context, 'Creator', creator);
  }

  setProducer(producer: string): void {
    setInfoText(this.context, 'Producer', producer);
  }

  setCreationDate(date: Date): void {
    setInfoDate(this.context, 'CreationDate', date);
  }

  setModificationDate(date: Date): void {
    setInfoDate(this.context, 'ModDate', date);
  }

  setLanguage(lang: string): void {
    this.catalog.set('Lang', PdfString.of(lang));
  }

  getTitle = (): string | undefined => infoText(this.context, 'Title');
  getAuthor = (): string | undefined => infoText(this.context, 'Author');
  getSubject = (): string | undefined => infoText(this.context, 'Subject');
  getKeywords = (): string | undefined => infoText(this.context, 'Keywords');
  getCreator = (): string | undefined => infoText(this.context, 'Creator');
  getProducer = (): string | undefined => infoText(this.context, 'Producer');
  getCreationDate = (): Date | undefined => infoDate(this.context, 'CreationDate');
  getModificationDate = (): Date | undefined => infoDate(this.context, 'ModDate');

  /** Embeds a file in the document (shown in a reader's attachments panel). */
  attach(data: Uint8Array, name: string, options: AttachmentOptions = {}): void {
    attachFile(this.context, this.catalog, data, name, options);
  }

  // ---- saving -------------------------------------------------------------------------------

  /** Whether an incremental save is possible: the document came from a file whose index was intact. */
  get canSaveIncrementally(): boolean {
    return !!this.loadReport && this.loadReport.startXref >= 0 && this.context.bytes.length > 0;
  }

  /** Whether the file carries digital signatures. */
  isSigned(): boolean {
    return hasSignatures(this.context, this.catalog);
  }

  /** The mode `auto` resolves to for `changed` appended objects. */
  chooseSaveMode(changed: number): SaveMode.Full | SaveMode.Incremental {
    if (!this.canSaveIncrementally) return SaveMode.Full;
    if (this.isSigned()) return SaveMode.Incremental;
    return changed / Math.max(1, this.context.xrefEntries().size) < INCREMENTAL_SHARE
      ? SaveMode.Incremental
      : SaveMode.Full;
  }

  /**
   * Writes the document. With no pages, `addDefaultPage` (by default: a new document whose
   * pages were never touched) adds a blank page to the written file, never to this document.
   */
  async save(options: SaveOptions = {}): Promise<Uint8Array> {
    this.#assertWritable();
    const pages = this.#list();
    const signed = this.canSaveIncrementally && this.isSigned();
    const requested = requestedSaveMode(this.context, options, {
      canSaveIncrementally: this.canSaveIncrementally,
      signed,
    });
    const addBlank = (options.addDefaultPage ?? this.#pristine) && !pages.length;
    const blank = addBlank ? this.#newPage(A4, false) : null;
    const repairTree = !!this.#treeRepair && !(signed && requested !== SaveMode.Full);
    if (blank) writePageTree(this.context, this.catalog, [blank]);
    else if (this.#pageTreeChanged || repairTree) {
      writePageTree(this.context, this.catalog, pages);
      this.#pageTreeChanged = false;
    }
    try {
      return await this.#write(options, requested, signed);
    } finally {
      if (blank) {
        writePageTree(this.context, this.catalog, pages);
        this.context.delete(blank.ref);
      }
    }
  }

  /** A new empty page; untracked pages are not in this document's page objects. */
  #newPage([width, height]: [number, number], tracked = true): PdfPage {
    const node = this.context.obj({ Type: 'Page', MediaBox: [0, 0, width, height], Resources: {} });
    const ref = this.context.register(node);
    return tracked ? this.#pageObject(ref, node) : new PdfPage(ref, node, this);
  }

  async #write(options: SaveOptions, requested: SaveMode, signed: boolean): Promise<Uint8Array> {
    await this.flush();
    const changed = incrementalChanges(this.context, requested, this.canSaveIncrementally, n =>
      this.chooseSaveMode(n)
    );
    const encryptor: ObjectEncryptor | undefined =
      this.#security && !(options.decrypt && !changed) ? this.#security : undefined;
    if (changed) {
      if (signed && !options.allowBreakingSignatures)
        assertSignedContentKept(this.context, changed);
      return writeIncremental(
        this.context,
        {
          changed,
          previous: this.loadReport!.startXref,
          xrefStream: this.loadReport!.xrefStream,
          offsets: options.offsets,
        },
        encryptor
      );
    }
    if (options.decrypt && this.#security) {
      this.context.trailerInfo.Encrypt = undefined;
      this.#security = null;
    }
    refreshDocumentId(this.context);
    if (this.#removed.size)
      detachPages(
        this.context,
        [...this.#removed].map(p => p.ref.objectNumber)
      );
    this.#removed.clear();
    const version = outputVersion(this.loadReport);
    const { useObjectStreams = true, dedupe } = options;
    return writeFull(this.context, { useObjectStreams, version, dedupe }, encryptor);
  }
}

/** Fonts that build their file data late (subset fonts) and must be finalized before saving. */
function isFinalizable(font: unknown): font is { finalize(): void } {
  return typeof (font as { finalize?: unknown } | null)?.finalize === 'function';
}

export { DEFAULT_PRODUCER, parseObject, StandardFont };
export type { AttachmentOptions, LoadOptions, SaveOptions };
