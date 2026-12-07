import { isCompoundFile } from './cfb/signature';
import type { DocImportWarning } from './doc/import-warning.enum';
import { DocxError, DocxErrorReason } from './errors';
import { Comment, readComments, writeComments } from './comments';
import { DefsEdit, DefsState } from './defs.types';
import { Block, cloneBlocks, newParagraph, Paragraph, ShapeInfo, walkParagraphs, setPPr } from './model';
import { Numbering } from './numbering';
import { DocxPackage } from './package';
import { ParseContext, parseBlocksSliced } from './parser';
import { writeBlocksSliced } from './serializer';
import { parseXmlSliced, serializeXmlSliced } from './xml-slices';
import { TaskSlicer } from '../core/utils/schedule.util';
import { Signer } from './fields';
import { readSignatureFields, SignatureField, writeSignatureFields } from './signature-fields';
import { StyleSheet } from './styles';
import { DocProtection } from './protection';
import { SettingsPart } from './settings-part';
import { DOC_VAR_PREFIX, readVariable, VariableSpec, variableDocVar } from './variables';
import { declareW14 } from './text-effects';
import { CitationStyle, readSources, Source, writeSources } from './bibliography';
import { DocProps, readAuthor, readModified } from './core-props';
import { DocMeta } from './doc-meta';
import type { NoteSettings } from './note-settings';
import { type ThemeChange, themeWith, writeThemePart } from './doc-theme';
import { loadHeaderParts, loadNoteParts } from './document-load';
import { isDeferred, realizeDeferred, releaseDeferred } from './render/deferred';
import { readTheme } from './render/drawing-color';
import isEqual from 'lodash-es/isEqual';
import { child, make, parseXml, R_NS, W_NS, withProp } from './xml';
import { Note, NoteKind, NotePart, PartType, StoryPart } from './document.types';
import { type PageFill, readPageColor, readPageFill, writePageBackground } from './page-fill';
import {
  addChartTo,
  addImageTo,
  bodyPicture,
  chartXmlOf,
  loadMedia,
  MediaContext,
  pictureKeysOf,
} from './document-media';
import {
  addListDefinition,
  findShapeIn,
  addNote,
  readLayoutSettings,
  REL,
  writeDefPart,
  writeNotePart,
  writeStoryPart,
  newHeaderFooter,
  contentWidthOf,
} from './document-parts';

export type { Note, StoryPart } from './document.types';
export { PartType } from './document.types';

export class DocxDocument {
  body: Block[] = [];
  finalSectPr: Element | null = null;
  /** View setting, not saved: resolved comments keep their text shading. */
  showResolved = false;
  styles!: StyleSheet;
  numbering!: Numbering;
  headers = new Map<string, StoryPart>();
  defaultTabPx = 48;
  evenAndOdd = false;
  /** Facing pages: even pages swap the left and right margins (w:mirrorMargins). */
  mirrorMargins = false;
  /** The gutter sits at the top of the page instead of its side (w:gutterAtTop). */
  gutterAtTop = false;
  /** Settings 17.15.1.10, .53, .24 and .37: zone in pixels; a limit of 0 means no limit. */
  hyphenation = { auto: false, zone: 24, limit: 0, caps: true };
  /** Page colour (w:background w:color) as RRGGBB, or null for none. */
  pageColor: string | null = null;
  /** A gradient or picture over the page colour (w:background with VML), or null. */
  pageFill: PageFill | null = null;
  private pageColorTouched = false;
  signatureFields: SignatureField[] = [];
  signers: Signer[] = [];
  comments: Comment[] = [];
  /** Bibliography sources (b:Sources) and the style citations are written in. */
  sources: Source[] = [];
  citationStyle: CitationStyle = CitationStyle.Apa;
  private sourcesSaved = false;
  /** Title, descriptive properties and file name; each change makes layout read them again. */
  readonly meta = new DocMeta();
  get title(): string { return this.meta.title; }
  set title(v: string) { this.meta.title = v; this.defsVersion++; }
  get fileName(): string { return this.meta.fileName; }
  set fileName(v: string) { if (v !== this.meta.fileName) { this.meta.fileName = v; this.defsVersion++; } }
  get props(): DocProps { return this.meta.props; }
  set props(v: DocProps) { this.meta.props = v; this.defsVersion++; }
  /** Typed template variables, kept as w:docVar entries in the settings. */
  variables: VariableSpec[] = [];
  private savedVariables: VariableSpec[] = [];
  /** The real body while a preview shows a filled copy in its place; saving always writes the real one. */
  private previewSaved: Block[] | null = null;
  /** Who last saved the file (cp:lastModifiedBy, else dc:creator); empty when unknown. */
  lastAuthor = '';
  /** When the file was last saved (dcterms:modified), or null when it does not say. */
  modified: number | null = null;
  private settings!: SettingsPart;
  private links = new Map<string, { url: string; saved: boolean }>();
  notes = new Map<string, Note>();
  private noteParts: Partial<Record<NoteKind, NotePart>> = {};
  private root!: Document;
  private bodyEl!: Element;
  private numberingDoc: Document | null = null;
  private numberingDirty = false;
  private stylesDoc: Document | null = null;
  private stylesDirty = false;
  private themeDirty = false;
  /** Bumped whenever the style or list definitions change, so cached layouts are dropped. */
  defsVersion = 0;
  /** Bumped with defsVersion when the style definitions change, for caches that read only styles. */
  stylesVersion = 0;
  /** Bumped when the list definitions change, for caches that read only numbering. */
  numberingVersion = 0;
  private urls: string[] = [];  private urlByPath = new Map<string, string>();
  private deferred: string[] = [];
  private theme: Document | null = null;
  private saving: Promise<unknown> = Promise.resolve();

  /** Set when the file was a Word 97-2003 document converted on open; saving writes a .docx. */
  convertedFrom: 'doc' | null = null;
  /** What opening could not carry over exactly (a .doc conversion) or had to repair (the package). */
  importWarnings: DocImportWarning[] = [];

  private constructor(private pkg: DocxPackage) {}

  static async open(data: ArrayBuffer | Uint8Array): Promise<DocxDocument> {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    // A .doc is converted first; the converter is its own chunk, loaded only for such files.
    const legacy = isCompoundFile(bytes);
    const converted = legacy ? await (await import('./doc/convert')).convertDocument(bytes) : null;
    const pkg = await DocxPackage.open(converted ? converted.bytes : data);
    const doc = new DocxDocument(pkg);
    if (converted) doc.convertedFrom = 'doc';
    doc.importWarnings = [...(converted?.warnings ?? []), ...pkg.warnings];
    await doc.load();
    return doc;
  }

  private async load() {
    const main = this.pkg.mainPart;
    this.root = await parseXmlSliced((await this.pkg.text(main))!, new TaskSlicer());
    const body = this.root.documentElement.getElementsByTagNameNS(W_NS, 'body')[0];
    if (!body) throw new DocxError(DocxErrorReason.NoBody);
    this.bodyEl = body;
    const rels = await this.pkg.rels(main);
    const partOf = async (type: string) => {
      const r = rels.find(x => x.type.endsWith(type));
      return r ? this.pkg.xml(this.pkg.resolveTarget(main, r.target)) : null;
    };
    const [theme, stylesDoc, numberingDoc, settings] = await Promise.all([
      partOf('/theme'),
      partOf('/styles'),
      partOf('/numbering'),
      partOf('/settings'),
    ]);
    this.theme = theme;
    this.stylesDoc = stylesDoc;
    this.styles = new StyleSheet(this.stylesDoc, this.theme);
    this.numberingDoc = numberingDoc;
    this.numbering = new Numbering(this.numberingDoc);
    const settingsRel = rels.find(r => r.type.endsWith('/settings'));
    this.settings = new SettingsPart(
      this.pkg,
      settingsRel ? this.pkg.resolveTarget(main, settingsRel.target) : null,
      settings
    );
    const layout = readLayoutSettings(settings?.documentElement);
    if (layout.tabPx) this.defaultTabPx = layout.tabPx;
    this.evenAndOdd = layout.evenAndOdd;
    this.mirrorMargins = layout.mirrorMargins;
    this.gutterAtTop = layout.gutterAtTop;
    this.hyphenation = layout.hyphenation;
    this.pageColor = readPageColor(this.root.documentElement);

    for (const r of rels) {
      if (r.type.endsWith('/hyperlink')) this.links.set(r.id, { url: r.target, saved: true });
    }
    const ctx: ParseContext = { media: await loadMedia(this.media, main), noteCount: { n: 0 } };
    this.pageFill = readPageFill(this.root.documentElement, ctx.media);
    if (this.pageFill && 'src' in this.pageFill && isDeferred(this.pageFill.src)) {
      const url = await realizeDeferred(this.pageFill.src, 794, 1123);
      if (url) this.pageFill = { ...this.pageFill, src: url };
    }
    this.body = await parseBlocksSliced(body, ctx, new TaskSlicer());
    if (!this.body.some(b => b.type === 'p')) this.body.push(newParagraph());
    this.finalSectPr = child(body, 'sectPr');

    const [headers, loaded, saved, comments, bib, lastAuthor, modified] = await Promise.all([
      loadHeaderParts(this.pkg, this.media, rels),
      loadNoteParts(this.pkg, this.media, rels),
      readSignatureFields(this.pkg),
      readComments(this.pkg),
      readSources(this.pkg),
      readAuthor(this.pkg),
      readModified(this.pkg),
      this.meta.read(this.pkg),
    ]);
    this.headers = headers;
    this.noteParts = loaded.parts;
    this.notes = loaded.notes;
    this.signatureFields = saved.fields;
    this.signers = saved.signers;
    this.comments = comments;
    this.sources = bib.sources;
    this.citationStyle = bib.style;
    this.sourcesSaved = bib.found;
    this.lastAuthor = lastAuthor;
    this.modified = modified;
    this.variables = [...this.settings.docVars]
      .map(([name, val]) => readVariable(name, val))
      .filter((v): v is VariableSpec => !!v);
    this.savedVariables = this.variables.map(v => ({ ...v }));
  }

  /** Creates an empty footnote or endnote with its reference mark paragraph. */
  createNote(kind: NoteKind, bidi: boolean): { key: string; id: string } {
    return addNote(this.noteParts, this.notes, kind, bidi);
  }

  markNote(key: string) {
    const note = this.notes.get(key);
    if (note) this.noteParts[note.kind]!.dirty = true;
  }

  private async writeNotes() {
    for (const kind of [NoteKind.Footnote, NoteKind.Endnote]) {
      const part = this.noteParts[kind];
      if (!part?.dirty) continue;
      await writeNotePart(this.pkg, kind, part, this.body, this.notes.values());
    }
  }

  /** Registers an external link; the relationship is written on save. */
  addLink(url: string): string {
    const id = `rIdDxLink${this.links.size + 1}`;
    this.links.set(id, { url, saved: false });
    return id;
  }

  linkTarget(id: string): string | null { return this.links.get(id)?.url ?? null; }

  get trackRevisions(): boolean { return this.settings.trackRevisions; }

  /** Even pages get their own header and footer (w:evenAndOddHeaders in the settings). */
  setEvenAndOdd(on: boolean) { this.evenAndOdd = on; this.settings.setEvenAndOdd(on); }

  setTracking(on: boolean) { this.settings.setTracking(on); }

  /** Sets or removes the page colour; Word shows it only with w:displayBackgroundShape in the settings. */
  setPageColor(color: string | null, fill: PageFill | null = null) {
    [this.pageColor, this.pageFill, this.pageColorTouched] = [color, fill, true];
    this.settings.setFlag('displayBackgroundShape', !!color || !!fill);
  }

  /** Sets the default tab stop, in twips; layout follows it. */
  setDefaultTab(twips: number) {
    this.defaultTabPx = Math.max(1, Math.round(twips)) / 15;
    this.settings.setDefaultTab(twips);
    this.defsVersion++;
  }

  get noteSettings(): NoteSettings { return this.settings.notes; }
  setNoteSettings(notes: NoteSettings) { this.settings.setNotes(notes); this.defsVersion++; }

  setMirrorMargins(on: boolean) { this.mirrorMargins = on; this.settings.setFlag('mirrorMargins', on); }
  setGutterAtTop(on: boolean) { this.gutterAtTop = on; this.settings.setFlag('gutterAtTop', on); }
  setAutoHyphenation(on: boolean) { this.hyphenation = { ...this.hyphenation, auto: on }; this.settings.setFlag('autoHyphenation', on); }
  /** Every hyphenation setting at once: the zone in pixels, the limit of hyphenated lines in a row (0 for none) and words in capitals. */
  setHyphenation(h: { auto: boolean; zone: number; limit: number; caps: boolean }) { this.hyphenation = { ...h }; this.settings.setHyphenation(h); }

  /** Restrict editing (w:documentProtection), as read or as last set. */
  get protection(): DocProtection | null { return this.settings.protection; }

  /** Replaces w:documentProtection; null removes it. */
  setProtection(el: Element | null) { this.settings.setProtection(el); }

  /** A macro-enabled package (.docm); its macros are kept and never run. */
  get macros(): boolean { return this.pkg.macros; }

  /** The theme's colour scheme keyed by slot (lt1, dk1, accent1...), Office colours where the file has none. */
  get themeColors(): Record<string, string> { return readTheme(this.theme).colors; }

  /** Drops the VBA project, so the next save is a plain .docx. */
  removeMacros(): Promise<void> { return this.pkg.removeMacros(); }

  /** Finds a text box or shape by id in the body and the headers. */
  findShape(id: number): ShapeInfo | null {
    const hit = findShapeIn(this.body, id);
    if (hit) return hit;
    for (const part of this.headers.values()) {
      const found = findShapeIn(part.blocks, id);
      if (found) return found;
    }
    return null;
  }

  /** Adds an image file to the package and returns its relationship and display URL. */
  async addImage(
    file: Blob,
    name: string,
    story: string | null
  ): Promise<{ relId: string; src: string }> {
    return addImageTo(this.media, this.storyOwner(story), file, name);
  }

  /** Adds a chart part (from `chartXml`) and returns its relationship and display source. */
  addChart(xml: string, story: string | null, workbook?: Uint8Array): Promise<{ relId: string; src: string }> {
    return addChartTo(this.media, this.storyOwner(story), xml, workbook);
  }

  /** The XML of a chart the story shows through `relId`, or null when it is not a chart. */
  chartXml(relId: string, story: string | null): Promise<string | null> { return chartXmlOf(this.pkg, this.storyOwner(story), relId); }

  /** The theme part, which chart previews colour their series from. */
  get themeDocument(): Document | null { return this.theme; }

  /** The part that holds a story's relationships: a header or footer part, or the main document. */
  private storyOwner(story: string | null): string {
    return story?.startsWith('part:') ? this.headers.get(story.slice(5))!.path : this.pkg.mainPart;
  }

  /** A key per body picture or chart relationship, equal for equal picture bytes, for comparing versions. */
  pictureKeys(): Promise<Map<string, string>> { return pictureKeysOf(this.pkg); }

  /** Copies a body picture of another document into this one's package. */
  async adoptPicture(
    from: DocxDocument,
    relId: string
  ): Promise<{ relId: string; src: string } | null> {
    const pic = await bodyPicture(from.pkg, relId);
    return pic ? this.addImage(pic.blob, pic.name, null) : null;
  }

  private get media(): MediaContext {
    return { pkg: this.pkg, urls: this.urls, deferred: this.deferred, theme: this.theme, byPath: this.urlByPath };
  }

  /** Text width of the last section, for new tables. */
  contentWidthTwips(): number { return contentWidthOf(this.finalSectPr); }

  /** Blocks of a story id: `part:<rId>`, or null for the body. */
  storyBlocks(story: string | null): Block[] {
    if (story?.startsWith('part:')) return this.headers.get(story.slice(5))?.blocks ?? this.body;
    if (story && /^(fn|en):/.test(story)) return this.notes.get(story)?.blocks ?? this.body;
    if (story?.startsWith('tb:')) return this.findShape(+story.slice(3))?.blocks ?? this.body;
    return this.body;
  }

  /** Adds a new empty header or footer and references it from a section. */
  createPart(
    kind: 'header' | 'footer',
    source: Paragraph | null,
    bidi: boolean,
    type: PartType = PartType.Default
  ): string {
    const { id, part, ref } = newHeaderFooter(this.pkg, this.headers, kind, bidi, type);
    this.headers.set(id, part);
    const sect = ((source ? child(source.pPr, 'sectPr') : this.finalSectPr)?.cloneNode(true) ??
      make('sectPr')) as Element;
    sect.insertBefore(ref, sect.firstChild);
    if (source) setPPr(source, withProp(source.pPr, 'pPr', 'sectPr', sect));
    else this.finalSectPr = sect;
    return id;
  }

  /** The numId of a usable list, creating the numbering part and definition when needed. */
  ensureList(kind: 'bullet' | 'number'): string {
    const found = this.numbering.findNum(kind);
    if (found) return found;
    if (!this.numberingDoc) {
      this.numberingDoc = parseXml(`<w:numbering xmlns:w="${W_NS}"/>`);
    }
    const numId = addListDefinition(this.numberingDoc, kind);
    this.numbering = new Numbering(this.numberingDoc);
    this.numberingVersion++;
    this.numberingDirty = true;
    return numId;
  }

  get defs(): DefsState { return { styles: this.stylesDoc, numbering: this.numberingDoc, theme: this.theme }; }
  /** Changes the theme's colours and fonts on a copy of the theme part, so undo keeps the old one. */
  applyTheme(change: ThemeChange) { this.themeDirty = true; this.restoreDefs({ ...this.defs, theme: themeWith(this.theme, change) }); }

  /** Changes style or list definitions on copies of their parts, so undo snapshots keep the old ones. */
  editDefs<T>(fn: (d: DefsEdit) => T): T {
    let styles: Document | null = null;
    let numbering: Document | null = null;
    const copy = (src: Document | null, tag: string) =>
      (src?.cloneNode(true) as Document | undefined) ?? parseXml(`<w:${tag} xmlns:w="${W_NS}"/>`);
    const out = fn({
      styles: () => (styles ??= copy(this.stylesDoc, 'styles')),
      numbering: () => (numbering ??= copy(this.numberingDoc, 'numbering')),
    });
    this.stylesDirty ||= !!styles;
    this.numberingDirty ||= !!numbering;
    this.restoreDefs({
      styles: styles ?? this.stylesDoc,
      numbering: numbering ?? this.numberingDoc,
    });
    return out;
  }

  restoreDefs(d: DefsState) {
    if (d.theme !== undefined && d.theme !== this.theme) { this.theme = d.theme; if (this.stylesDoc) this.styles = new StyleSheet(this.stylesDoc, this.theme); this.stylesVersion++; this.defsVersion++; }
    if (d.styles === this.stylesDoc && d.numbering === this.numberingDoc) return;
    if (d.styles !== this.stylesDoc) {
      this.styles = new StyleSheet((this.stylesDoc = d.styles), this.theme);
      this.stylesVersion++;
    }
    if (d.numbering !== this.numberingDoc) {
      this.numbering = new Numbering((this.numberingDoc = d.numbering));
      this.numberingVersion++;
    }
    this.defsVersion++;
  }

  /**
   * Writes the package. A long body is written in slices, with the page free between them, from a
   * copy of the blocks taken at the start; saves run one after another.
   */
  save(): Promise<Blob> {
    const run = this.saving.then(() => this.write());
    this.saving = run.catch(() => undefined);
    return run;
  }

  /**
   * The package with `blocks` as its body, for a generated copy such as a merged contract. The
   * blocks are copied now, so the caller may change or drop them once this returns.
   */
  saveCopy(blocks: Block[]): Promise<Blob> {
    const copy = cloneBlocks(blocks);
    const run = this.saving.then(() => this.write(copy));
    this.saving = run.catch(() => undefined);
    return run;
  }

  private async write(copy?: Block[]): Promise<Blob> {
    const slicer = new TaskSlicer();
    const blocks = copy ?? cloneBlocks(this.previewSaved ?? this.body);
    const finalSectPr = this.finalSectPr;
    // A fresh w:body, built detached and swapped in: the old one may hold live child lists from
    // parsing, which some DOMs (jsdom) refresh in full on every append or removal.
    const body = this.bodyEl.cloneNode(false) as Element;
    await writeBlocksSliced(blocks, body, slicer);
    if (finalSectPr) body.appendChild(finalSectPr.cloneNode(true));
    if (slicer.due()) await slicer.next();
    this.bodyEl.replaceWith(body);
    this.bodyEl = body;
    if (this.pageColorTouched)
      writePageBackground(this.root.documentElement, body, this.pageColor, this.pageFill);
    declareW14(this.root.documentElement);
    this.pkg.write(this.pkg.mainPart, await serializeXmlSliced(this.root, body, slicer));
    // The written copy is not kept: the blocks still hold the parsed elements, so keeping it doubles the document in memory.
    const bare = body.cloneNode(false) as Element;
    body.replaceWith(bare);
    this.bodyEl = bare;
    if (this.numberingDirty && this.numberingDoc)
      await writeDefPart(this.pkg, 'numbering', this.numberingDoc);
    if (this.stylesDirty && this.stylesDoc) await writeDefPart(this.pkg, 'styles', this.stylesDoc);
    if (this.themeDirty && this.theme) await writeThemePart(this.pkg, this.theme);
    for (const part of this.headers.values()) {
      if (part.dirty) await writeStoryPart(this.pkg, part);
    }
    await writeSignatureFields(this.pkg, this.signatureFields, this.signers);
    for (const [id, link] of this.links) {
      if (link.saved) continue;
      await this.pkg.addRelationship(this.pkg.mainPart, `${REL}/hyperlink`, link.url, id, true);
      link.saved = true;
    }
    await this.writeNotes();
    await writeComments(this.pkg, this.comments);
    if (this.sources.length || this.sourcesSaved) {
      await writeSources(this.pkg, this.sources, this.citationStyle);
      this.sourcesSaved = true;
    }
    await this.meta.write(this.pkg);
    if (!isEqual(this.variables, this.savedVariables)) {
      const kept = [...this.settings.docVars].filter(([name]) => !name.startsWith(DOC_VAR_PREFIX));
      this.settings.setDocVars(new Map([...kept, ...this.variables.map(variableDocVar)]));
      this.savedVariables = this.variables.map(v => ({ ...v }));
    }
    await this.settings.write(this.pkg.mainPart);
    return this.pkg.toBlob();
  }

  get previewing(): boolean { return this.previewSaved !== null; }

  /** Shows the blocks in place of the body until endPreview. */
  beginPreview(blocks: Block[]) {
    this.previewSaved ??= this.body;
    this.body = blocks;
  }

  endPreview() {
    if (!this.previewSaved) return;
    this.body = this.previewSaved;
    this.previewSaved = null;
  }

  dispose() {
    this.urls.forEach(u => URL.revokeObjectURL(u)); this.urlByPath.clear();
    releaseDeferred(this.deferred);
  }

  paragraphs() { return walkParagraphs(this.body); }
}

export { R_NS };
