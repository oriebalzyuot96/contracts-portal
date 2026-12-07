/**
 * The flow as Rich Text Format 1.9: text with character formatting (fonts, size, bold, italic,
 * underline, strike, colour, highlight, super and subscript), paragraphs (alignment, direction,
 * indent, page break, outline level, list labels), tables with header rows, PNG and JPEG pictures,
 * the default header and footer, comments as annotations and the page setup. Arabic runs carry the complex-script keywords
 * and right-to-left paragraphs and rows the right-to-left ones. Written as 7-bit text: anything
 * outside ASCII is a \u escape.
 */
import {
  FlowAlign,
  type FlowBlock,
  type FlowDocument,
  type FlowMark,
  type FlowParagraph,
  type FlowRun,
  type FlowTable,
} from './flow';
import { hexLines, imageSize, pxToTwips, rtfText } from './rtf-text';

const HALF_POINTS = 2;
const TWIPS_PER_PT = 20;
const BORDER = '\\brdrs\\brdrw10';
const LIST_HANG = 360;

class RtfWriter {
  private readonly fonts: string[] = [];
  private readonly colors: string[] = [];
  private readonly ranges = new Set<number>();

  constructor(private readonly flow: FlowDocument) {}

  private font(name: string): number {
    const known = this.fonts.indexOf(name);
    if (known >= 0) return known;
    this.fonts.push(name);
    return this.fonts.length - 1;
  }

  /** Colour table index, from 1 (index 0 is the automatic colour). */
  private color(hex: string): number {
    const value = hex.replace('#', '').toUpperCase();
    const known = this.colors.indexOf(value);
    if (known >= 0) return known + 1;
    this.colors.push(value);
    return this.colors.length;
  }

  write(): string {
    const body = this.blocks(this.flow.blocks, 0);
    const header = this.flow.header.length ? `{\\header ${this.blocks(this.flow.header, 0)}}` : '';
    const footer = this.flow.footer.length ? `{\\footer ${this.blocks(this.flow.footer, 0)}}` : '';
    const g = this.flow.page;
    const page = `\\paperw${g.width}\\paperh${g.height}${g.landscape ? '\\landscape' : ''}\\margl${g.left}\\margr${g.right}\\margt${g.top}\\margb${g.bottom}`;
    const rtl = this.flow.rtl ? '\\rtldoc' : '';
    const fontTable = this.fonts.length
      ? `{\\fonttbl${this.fonts.map((f, i) => `{\\f${i}\\fnil\\fcharset0 ${rtfText(f)};}`).join('')}}`
      : '{\\fonttbl{\\f0\\fnil\\fcharset0 Arial;}}';
    const colorTable = `{\\colortbl;${this.colors.map(c => `\\red${parseInt(c.slice(0, 2), 16)}\\green${parseInt(c.slice(2, 4), 16)}\\blue${parseInt(c.slice(4), 16)};`).join('')}}`;
    const info = this.flow.title ? `{\\info{\\title ${rtfText(this.flow.title)}}}` : '';
    return `{\\rtf1\\ansi\\ansicpg1252\\uc1\\deff0${rtl}\r\n${fontTable}\r\n${colorTable}\r\n${info}${page}\\sectd${rtl ? '\\rtlsect' : ''}\r\n${header}${footer}${body}}`;
  }

  private blocks(list: FlowBlock[], depth: number): string {
    if (depth > 0) {
      const parts = list.map(b => (b.type === 'p' ? this.paragraph(b, 'cell') : this.table(b, depth)));
      return parts.join('\\par\r\n');
    }
    let out = '';
    for (const b of list) out += b.type === 'p' ? this.paragraph(b, 'body') : this.table(b, depth);
    return out;
  }

  private align(p: FlowParagraph): string {
    if (p.align === FlowAlign.Center) return '\\qc';
    if (p.align === FlowAlign.Justify) return '\\qj';
    const right = (p.align === FlowAlign.End) !== p.rtl;
    return right ? '\\qr' : '\\ql';
  }

  private run(r: FlowRun): string {
    const f = this.font(r.font || 'Arial');
    const size = Math.max(1, Math.round(r.sizePt * HALF_POINTS));
    let props = r.rtl ? `\\rtlch\\fcs1\\af${f}\\afs${size}${r.bold ? '\\ab' : ''}${r.italic ? '\\ai' : ''}` : `\\ltrch\\f${f}\\fs${size}${r.bold ? '\\b' : ''}${r.italic ? '\\i' : ''}`;
    if (r.underline) props += '\\ul';
    if (r.strike) props += '\\strike';
    if (r.vertAlign) props += r.vertAlign === 'superscript' ? '\\super' : '\\sub';
    if (r.color) props += `\\cf${this.color(r.color)}`;
    if (r.background) props += `\\highlight${this.color(r.background)}`;
    return `{${props} ${rtfText(r.text)}}`;
  }

  private picture(id: number, widthPx: number, heightPx: number): string {
    const image = this.flow.pictures[id];
    if (!image || (image.type !== 'image/png' && image.type !== 'image/jpeg')) return '';
    const own = imageSize(image.bytes) ?? { width: widthPx, height: heightPx };
    const kind = image.type === 'image/png' ? '\\pngblip' : '\\jpegblip';
    return `{\\pict${kind}\\picw${own.width}\\pich${own.height}\\picwgoal${pxToTwips(widthPx)}\\pichgoal${pxToTwips(heightPx)}\r\n${hexLines(image.bytes)}}`;
  }

  /** A comment's range as an annotation bookmark, and the annotation itself where Word put its reference mark. */
  private comment(m: FlowMark): string {
    if (m.type !== 'commentStart' && m.type !== 'commentEnd' && m.type !== 'commentRef') return '';
    const c = this.flow.comments?.[m.index];
    if (!c) return '';
    const tag = `c${m.index + 1}`;
    if (m.type === 'commentStart') {
      this.ranges.add(m.index);
      return `{\\*\\atrfstart ${tag}}`;
    }
    if (m.type === 'commentEnd') return this.ranges.has(m.index) ? `{\\*\\atrfend ${tag}}` : '';
    const ref = this.ranges.has(m.index) ? `{\\*\\atnref ${tag}}` : '';
    const text = c.paragraphs.map(t => `\\pard\\plain ${rtfText(t)}`).join('\\par ');
    return `{\\*\\atnid ${rtfText(c.initials)}}{\\*\\atnauthor ${rtfText(c.author)}}\\chatn {\\*\\annotation${ref}${text}}`;
  }

  private paragraph(p: FlowParagraph, where: 'body' | 'cell'): string {
    const indent = Math.round(p.indentPt * TWIPS_PER_PT) + (p.label ? LIST_HANG : 0);
    const start = p.rtl ? '\\ri' : '\\li';
    let props = `\\pard\\plain${p.rtl ? '\\rtlpar' : '\\ltrpar'}${where === 'cell' ? '\\intbl' : ''}${this.align(p)}`;
    if (indent) props += `${start}${indent}`;
    if (p.label) props += `\\fi-${LIST_HANG}`;
    if (p.pageBreakBefore) props += '\\pagebb';
    if (p.heading) props += `\\outlinelvl${p.heading - 1}`;
    let text = '';
    if (p.label) text += `${this.run({ text: p.label, bold: false, italic: false, underline: false, strike: false, color: null, background: null, sizePt: 11, font: 'Arial', vertAlign: null, rtl: p.rtl })}\\tab `;
    for (const i of p.inlines) {
      if (i.kind === 'text') text += this.run(i);
      else if (i.kind === 'break') text += '\\line ';
      else if (i.kind === 'tab') text += '\\tab ';
      else if (i.kind === 'picture') text += this.picture(i.id, i.widthPx, i.heightPx);
      else if (i.kind === 'mark') text += this.comment(i.mark);
    }
    return `${props} ${text}${where === 'cell' ? '' : '\\par'}\r\n`;
  }

  /** Columns share the text width evenly; a cell that spans takes that many; tables inside cells are written as their paragraphs. */
  private table(t: FlowTable, depth: number): string {
    if (depth > 0) return t.rows.map(r => r.cells.map(c => this.blocks(c.blocks, depth)).join('')).join('');
    const g = this.flow.page;
    const width = Math.max(1000, g.width - g.left - g.right);
    const columns = Math.max(1, ...t.rows.map(r => r.cells.reduce((n, c) => n + c.span, 0)));
    const unit = Math.floor(width / columns);
    let out = '';
    for (const row of t.rows) {
      let x = 0;
      let head = `\\trowd\\trgaph108${t.rtl ? '\\rtlrow' : '\\ltrrow'}${row.header ? '\\trhdr' : ''}`;
      for (const c of row.cells) {
        x += unit * c.span;
        head += `\\clbrdrt${BORDER}\\clbrdrl${BORDER}\\clbrdrb${BORDER}\\clbrdrr${BORDER}\\cellx${x}`;
      }
      out += head + '\r\n';
      for (const c of row.cells) {
        const content = this.blocks(c.blocks, 1);
        out += `${content || '\\pard\\intbl '}\\cell\r\n`;
      }
      out += '\\row\r\n';
    }
    return out + '\\pard\\par\r\n';
  }
}

/** The document as an RTF file's text. */
export function documentRtf(flow: FlowDocument): string {
  return new RtfWriter(flow).write();
}
