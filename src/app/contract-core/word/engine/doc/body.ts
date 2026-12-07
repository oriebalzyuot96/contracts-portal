import { applyChp, Chp, rPrXml } from './chp';
import { esc, xmlSafe } from './common';
import { applyPap, Pap, pPrXml } from './pap';
import { Rels } from './parts';
import { DocModel } from './reader';
import { findRun } from './text';
import { tableXml } from './table-xml';
import { FieldMode, FieldPhase, StoryKind } from './body.enum';
import { DocImportWarning } from './import-warning.enum';

export { StoryKind };

/** A paragraph of a story: [start, end) including its mark at end - 1. */
export interface Para {
  start: number;
  end: number;
  mark: string;
  pap: Pap;
}

interface Field {
  mode: FieldMode;
  phase: FieldPhase;
  /** The code of a field written as a hyperlink, read up to its separator. */
  instr: string;
}

/** Longest field code read ahead to tell a HYPERLINK field from the others. */
const MAX_CODE_SCAN = 512;

/** What the writer needs from the conversion as a whole. */
export interface WriterHost {
  model: DocModel;
  /** XML to emit before the character at a position: bookmarks and comment ranges. */
  markers: Map<number, string[]>;
  footnoteIds: Map<number, number>;
  endnoteIds: Map<number, number>;
  commentIds: Map<number, number>;
  /** Placeholder for a picture written once its bytes are read; returns the run content. */
  picture(location: number, rels: Rels): string;
  /**
   * Run content for the floating shape anchored at this 0x08 character; empty when it has none.
   * `special` is the character's fSpec: only a special 0x08 without a shape is reported as lost.
   */
  shape(cp: number, rels: Rels, special: boolean): string;
  warn(warning: DocImportWarning): void;
  /** sectPr XML for the section ending at this paragraph mark, if one does. */
  sectionAt(markCp: number): string | null;
  sectionEnds: Set<number>;
  nextRevision(): number;
}

/** Runs merge only when they belong to the same revision. */
const revKey = (chp: Chp) =>
  `${chp.ins ? 'i' + (chp.insAuthor ?? 0) : ''}${chp.del ? 'd' + (chp.delAuthor ?? 0) : ''}`;

/** Writes the paragraphs and tables of one story ([start, end) of the document text) as XML. */
export class StoryWriter {
  private fields: Field[] = [];
  private linkOpen = false;
  private run: { rPr: string; chp: Chp; body: string } | null = null;
  private text = '';
  /** The element the buffered text is written in: w:t, or w:instrText for a field code. */
  private textTag = 'w:t';
  private out = '';

  constructor(
    private readonly host: WriterHost,
    readonly rels: Rels,
    private readonly kind: StoryKind
  ) {}

  blocks(start: number, end: number): string {
    const paras = this.paragraphs(start, end);
    return tableXml(paras, p => this.paragraph(p));
  }

  paragraphs(start: number, end: number): Para[] {
    const m = this.host.model;
    const out: Para[] = [];
    let s = start;
    for (let cp = start; cp < end; cp++) {
      const ch = m.text.charAt(cp);
      const isMark =
        ch === '\r' ||
        ch === '\u0007' ||
        (ch === '\u000c' && this.kind === StoryKind.Main && this.host.sectionEnds.has(cp + 1));
      if (!isMark) continue;
      out.push({ start: s, end: cp + 1, mark: ch, pap: this.papOf(cp) });
      s = cp + 1;
    }
    if (s < end) out.push({ start: s, end: end + 1, mark: '', pap: this.papOf(end - 1) });
    return out;
  }

  private papOf(cp: number): Pap {
    const m = this.host.model;
    const fc = m.text.fcOf(cp);
    const i = findRun(m.papx, fc);
    const bytes = i >= 0 ? m.papx.props[i] : null;
    const pap = applyPap(
      { istd: bytes && bytes.length >= 2 ? bytes[0] | (bytes[1] << 8) : 0 },
      bytes ? bytes.subarray(2) : null
    );
    const piece = m.text.pieceAt(cp);
    if (piece?.grpprl) applyPap(pap, piece.grpprl);
    if (pap.huge !== undefined && m.data)
      applyPap(pap, m.data.slice(pap.huge + 2, m.data.u16(pap.huge)));
    return pap;
  }

  /** One w:p. Table paragraphs come here too, with their cell or row mark. */
  paragraph(p: Para): string {
    const m = this.host.model;
    this.out = '';
    const textEnd = p.end - 1;
    for (const r of m.text.runs(p.start, Math.min(textEnd, m.text.length), m.chpx)) {
      const style = m.styleChp(p.pap.istd);
      const chp = applyChp({}, r.chpx, k => !!style[k]);
      if (r.prm) applyChp(chp, r.prm, k => !!style[k]);
      for (let cp = r.start; cp < r.end; cp++) this.char(cp, chp);
    }
    this.closeRun();
    this.emitMarkers(textEnd);
    if (this.linkOpen) {
      this.out += '</w:hyperlink>';
      this.linkOpen = false;
    }
    const markChp = this.markChp(textEnd, p.pap);
    const head = this.styleRef(p.pap);
    const numPr =
      p.pap.ilfo !== undefined
        ? `<w:numPr><w:ilvl w:val="${p.pap.ilvl ?? 0}"/><w:numId w:val="${p.pap.ilfo > 0 ? p.pap.ilfo : 0}"/></w:numPr>`
        : '';
    let pPr = pPrXml(p.pap, head, numPr);
    const markRpr = markChp ? rPrXml(markChp, m.fonts, i => m.styleIds.get(i) ?? null) : '';
    if (markRpr) pPr += `<w:rPr>${markRpr}</w:rPr>`;
    const sect = this.kind === StoryKind.Main ? this.host.sectionAt(textEnd) : null;
    if (sect) pPr += `<w:sectPr>${sect}</w:sectPr>`;
    return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${this.out}</w:p>`;
  }

  private styleRef(pap: Pap): string {
    const id = this.host.model.styleIds.get(pap.istd);
    return pap.istd !== 0 && id ? `<w:pStyle w:val="${esc(id)}"/>` : '';
  }

  private markChp(cp: number, pap: Pap): Chp | null {
    const m = this.host.model;
    if (cp >= m.text.length) return null;
    const r = m.text.runs(cp, cp + 1, m.chpx)[0];
    if (!r) return null;
    const style = m.styleChp(pap.istd);
    const chp = applyChp({}, r.chpx, k => !!style[k]);
    if (r.prm) applyChp(chp, r.prm, k => !!style[k]);
    delete chp.ins;
    delete chp.del;
    delete chp.spec;
    delete chp.picLocation;
    return chp;
  }

  private emitMarkers(cp: number) {
    const list = this.host.markers.get(cp);
    if (!list) return;
    this.closeRun();
    this.out += list.join('');
  }

  private char(cp: number, chp: Chp) {
    const m = this.host.model;
    this.emitMarkers(cp);
    const ch = m.text.charAt(cp);
    const code = ch.charCodeAt(0);
    if (code === 0x13) return this.fieldBegin(cp, chp);
    if (code === 0x14) return this.fieldSeparate(chp);
    if (code === 0x15) return this.fieldEnd(chp);
    const top = this.fields[this.fields.length - 1];
    if (this.skipping()) {
      if (top?.mode === FieldMode.Link && top.phase === FieldPhase.Instr) top.instr += ch;
      return;
    }
    if (top?.mode === FieldMode.Complex && top.phase === FieldPhase.Instr) {
      if (code >= 0x20) this.addText(chp, 'w:instrText', ch);
      return;
    }
    if (code === 0x08) {
      const xml = this.host.shape(cp, this.rels, !!chp.spec);
      if (xml) this.element(chp, xml);
      return;
    }
    if (chp.spec) {
      if (code === 0x01) {
        if (!chp.data && chp.picLocation !== undefined)
          this.element(chp, this.host.picture(chp.picLocation, this.rels));
        return;
      }
      if (code === 0x02) return this.noteRef(cp, chp);
      if (code === 0x05) return this.commentRef(cp, chp);
      if (code === 0x28 && chp.symbol) {
        const font = m.fonts[chp.symbol.font] ?? 'Symbol';
        return this.element(
          chp,
          `<w:sym w:font="${esc(font)}" w:char="${chp.symbol.char.toString(16).toUpperCase().padStart(4, '0')}"/>`
        );
      }
      if (code < 0x20) return;
    }
    switch (code) {
      case 0x09:
        return this.element(chp, '<w:tab/>');
      case 0x0b:
        return this.element(chp, '<w:br/>');
      case 0x0c:
        return this.element(chp, '<w:br w:type="page"/>');
      case 0x0e:
        return this.element(chp, '<w:br w:type="column"/>');
      case 0x1e:
        return this.element(chp, '<w:noBreakHyphen/>');
      case 0x1f:
        return this.element(chp, '<w:softHyphen/>');
    }
    if (code < 0x20) return;
    this.addText(chp, chp.del ? 'w:delText' : 'w:t', ch);
  }

  /** Field codes go in runs of their own, as Word writes them. */
  private addText(chp: Chp, tag: string, ch: string) {
    if (tag !== this.textTag && (tag === 'w:instrText' || this.textTag === 'w:instrText'))
      this.closeRun();
    this.openRun(chp);
    if (tag !== this.textTag) this.flushText();
    this.textTag = tag;
    this.text += ch;
  }

  private noteRef(cp: number, chp: Chp) {
    if (this.kind === StoryKind.Footnote) return this.element(chp, '<w:footnoteRef/>');
    if (this.kind === StoryKind.Endnote) return this.element(chp, '<w:endnoteRef/>');
    const fn = this.host.footnoteIds.get(cp);
    if (fn !== undefined) return this.element(chp, `<w:footnoteReference w:id="${fn}"/>`);
    const en = this.host.endnoteIds.get(cp);
    if (en !== undefined) return this.element(chp, `<w:endnoteReference w:id="${en}"/>`);
  }

  private commentRef(cp: number, chp: Chp) {
    if (this.kind === StoryKind.Comment) return this.element(chp, '<w:annotationRef/>');
    const id = this.host.commentIds.get(cp);
    if (id !== undefined) this.element(chp, `<w:commentReference w:id="${id}"/>`);
  }

  // ---- fields ----

  /** Inside the code of a field written as a hyperlink, nothing is written. */
  private skipping(): boolean {
    return this.fields.some(
      f => f.mode === FieldMode.Skip || (f.mode === FieldMode.Link && f.phase === FieldPhase.Instr)
    );
  }

  /** The first word of the code of the field starting at `cp`, upper-cased. */
  private fieldWord(cp: number): string {
    const m = this.host.model;
    let code = '';
    const end = Math.min(m.text.length, cp + 1 + MAX_CODE_SCAN);
    for (let i = cp + 1; i < end; i++) {
      const c = m.text.charAt(i);
      if (c === '\u0013' || c === '\u0014' || c === '\u0015') break;
      const wordEnded = /\s/.test(c) && code.length > 0 && !/\s/.test(code[code.length - 1]);
      code += c;
      if (wordEnded) break;
    }
    return code.trim().split(/\s+/)[0]?.toUpperCase() ?? '';
  }

  private fieldBegin(cp: number, chp: Chp) {
    if (this.skipping()) {
      this.fields.push({ mode: FieldMode.Skip, phase: FieldPhase.Instr, instr: '' });
      return;
    }
    const word = this.fieldWord(cp);
    if (word === 'EMBED') this.host.warn(DocImportWarning.EmbeddedObject);
    // A hyperlink becomes w:hyperlink, as Word converts it, unless it sits in another link or field code.
    const inCode = this.fields.some(f => f.phase === FieldPhase.Instr);
    if (word === 'HYPERLINK' && !this.linkOpen && !inCode) {
      this.fields.push({ mode: FieldMode.Link, phase: FieldPhase.Instr, instr: '' });
      return;
    }
    this.fields.push({ mode: FieldMode.Complex, phase: FieldPhase.Instr, instr: '' });
    this.fieldChar(chp, 'begin');
  }

  private fieldChar(chp: Chp, type: string) {
    this.closeRun();
    this.element(chp, `<w:fldChar w:fldCharType="${type}"/>`);
    this.closeRun();
  }

  private fieldSeparate(chp: Chp) {
    const f = this.fields[this.fields.length - 1];
    if (!f || f.phase !== FieldPhase.Instr) return;
    f.phase = FieldPhase.Result;
    if (f.mode === FieldMode.Complex) this.fieldChar(chp, 'separate');
    else if (f.mode === FieldMode.Link) this.openLink(f.instr);
  }

  private fieldEnd(chp: Chp) {
    const f = this.fields.pop();
    if (!f) return;
    if (f.mode === FieldMode.Complex) this.fieldChar(chp, 'end');
    else if (f.mode === FieldMode.Link && f.phase === FieldPhase.Result && this.linkOpen) {
      this.closeRun();
      this.out += '</w:hyperlink>';
      this.linkOpen = false;
    }
  }

  private openLink(instr: string) {
    const quoted = [...instr.matchAll(/"([^"]*)"/g)].map(x => x[1]);
    const anchorSwitch = /\\l\s+"([^"]*)"/.exec(instr)?.[1] ?? null;
    const url =
      quoted.find(q => q !== anchorSwitch) ?? /HYPERLINK\s+([^\s\\"]+)/i.exec(instr)?.[1] ?? null;
    this.closeRun();
    if (url) {
      const id = this.rels.add('hyperlink', url, true);
      this.out += `<w:hyperlink r:id="${id}"${anchorSwitch ? ` w:anchor="${esc(anchorSwitch)}"` : ''} w:history="1">`;
    } else if (anchorSwitch)
      this.out += `<w:hyperlink w:anchor="${esc(anchorSwitch)}" w:history="1">`;
    else return;
    this.linkOpen = true;
  }

  // ---- runs ----

  private element(chp: Chp, xml: string) {
    this.openRun(chp);
    this.flushText();
    this.run!.body += xml;
  }

  private openRun(chp: Chp) {
    if (this.run && this.run.chp === chp) return;
    const m = this.host.model;
    const rPr = rPrXml(chp, m.fonts, i => m.styleIds.get(i) ?? null);
    if (this.run && this.run.rPr === rPr && revKey(this.run.chp) === revKey(chp)) return;
    this.closeRun();
    this.run = { rPr, chp, body: '' };
  }

  private flushText() {
    if (!this.text || !this.run) return;
    const tag = this.textTag;
    this.run.body += `<${tag} xml:space="preserve">${xmlSafe(this.text)}</${tag}>`;
    this.text = '';
  }

  private closeRun() {
    if (!this.run) return;
    this.flushText();
    const { rPr, chp, body } = this.run;
    this.run = null;
    if (!body) return;
    let xml = `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${body}</w:r>`;
    const m = this.host.model;
    const mark = (tag: string, author: number | undefined, date: string | null | undefined) =>
      `<w:${tag} w:id="${this.host.nextRevision()}" w:author="${esc(m.revAuthors[author ?? 0] || 'Unknown')}"${date ? ` w:date="${date}"` : ''}>`;
    if (chp.del) xml = `${mark('del', chp.delAuthor, chp.delDate)}${xml}</w:del>`;
    if (chp.ins) xml = `${mark('ins', chp.insAuthor, chp.insDate)}${xml}</w:ins>`;
    this.out += xml;
  }
}
