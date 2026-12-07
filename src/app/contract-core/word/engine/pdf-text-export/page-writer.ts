/**
 * Draws one laid-out page as text and vectors and tags it. Paint order follows the editor's page:
 * the paper, objects behind the text, boxes, running headers and footers, line numbers, body text,
 * footnotes, objects in front, then text boxes. Running content, boxes and decorative objects are
 * artifacts; body paragraphs become H1-H6, P, L/LI/Lbl/LBody inside Table/TR/TH/TD as the
 * document model says; pictures are Figures with their alternative text; footnotes are Notes;
 * links are Link elements over their annotations.
 */
import {
  PdfString,
  StructureType,
  type PdfDict,
  type PdfDocument,
  type PdfPage,
  type StructureBuilder,
} from '@contract-core/pdf-library';
import type { TrueTypeFont } from '@contract-core/pdf-library/fonts/truetype';
import type { Draw, Page } from '../layout';
import type { PageFill } from '../page-fill';
import { type Paragraph, paragraphText } from '../model';
import { stackOrder } from '../object-render';
import { hexColor } from './colors';
import type { FontSet } from './font-set';
import { fillColor } from './glyphs';
import { type Languages, sameLanguage } from './language';
import { type LinePainter, type LinePaint, paintLine } from './line-paint';
import { cm, lineMatrix } from './matrix';
import { gradientOps, pictureOps } from './page-background';
import { anchorOps, numOps, objectAlt, rectsOps } from './page-objects';
import { StoryKind } from './pdf-text-export.enum';
import type { HeadingMark, LinkSpan, ParagraphRole } from './pdf-text-export.types';
import type { PictureStore } from './pictures';
import { DocumentRoles, storyKind } from './structure';
import { objectHidden } from '../object-names';

type LineDraw = Extract<Draw, { t: 'line' }>;
type AnchorDraw = Extract<Draw, { t: 'anchor' }>;

const PT = 0.75;
const HEADINGS = [
  StructureType.Heading1,
  StructureType.Heading2,
  StructureType.Heading3,
  StructureType.Heading4,
  StructureType.Heading5,
  StructureType.Heading6,
];

/** State shared by every page of one export. */
export interface WriterState {
  pdf: PdfDocument;
  tags: StructureBuilder;
  fonts: FontSet;
  pictures: PictureStore;
  langs: Languages;
  /** Language of the Document element; elements in another language say theirs. */
  docLang: string;
  roles: DocumentRoles;
  headings: HeadingMark[];
  bookmarks: Map<string, { pageIndex: number; top: number }>;
  internalLinks: { annot: PdfDict; anchor: string }[];
  /** Open grouping elements (tables, rows, cells, lists), by key, outermost first. */
  open: string[];
  seen: Set<Paragraph>;
}

/** Consecutive lines of one paragraph in one story. */
interface LineGroup {
  para: Paragraph;
  story: string | null;
  lines: LineDraw[];
}

function groupLines(lines: LineDraw[]): LineGroup[] {
  const out: LineGroup[] = [];
  for (const d of lines) {
    const last = out[out.length - 1];
    if (last && last.para === d.para && last.story === d.story) last.lines.push(d);
    else out.push({ para: d.para, story: d.story, lines: [d] });
  }
  return out;
}

const hasLabel = (g: LineGroup) => g.lines[0].line.segs.some(s => s.kind === 'label' && !s.xe);

export class PageWriter {
  readonly #fontNames = new Map<TrueTypeFont, string>();
  readonly #imageNames = new Map<string, string | null>();
  readonly #painter: LinePainter;

  constructor(
    private readonly state: WriterState,
    private readonly layout: Page,
    private readonly pageIndex: number,
    private readonly page: PdfPage
  ) {
    this.#painter = {
      fonts: state.fonts,
      font: font => this.#fontResource(font),
      image: src => this.#imageResource(src),
      langs: state.langs,
    };
  }

  #fontResource(font: TrueTypeFont): string {
    let name = this.#fontNames.get(font);
    if (!name) {
      name = this.page.addResource('Font', 'F', font.ref).asString();
      this.#fontNames.set(font, name);
    }
    return name;
  }

  #imageResource(src: string): string | null {
    if (this.#imageNames.has(src)) return this.#imageNames.get(src)!;
    const image = this.state.pictures.get(src);
    const name = image ? this.page.addResource('XObject', 'Im', image.ref).asString() : null;
    this.#imageNames.set(src, name);
    return name;
  }

  #push(...ops: string[]): void {
    const list = ops.filter(Boolean);
    if (list.length) this.page.pushOperators(list.join('\n'));
  }

  #artifact(ops: string[], kind = 'Layout'): void {
    const list = ops.filter(Boolean);
    if (list.length) this.state.tags.artifact(this.page, () => this.#push(...list), kind);
  }

  draw(paper: string | null, paperFill: PageFill | null = null): void {
    const { width, height, draws } = this.layout;
    this.#push('q', `${PT} 0 0 ${-PT} 0 ${height * PT} cm`);
    const fill = hexColor(paper);
    if (fill && (fill !== '#ffffff' || paperFill))
      this.#artifact([`${fillColor(fill)} 0 0 ${width} ${height} re f`], 'Background');
    if (paperFill) this.#artifact([this.#fillOps(paperFill, fill ?? '#ffffff')], 'Background');
    const anchors = stackOrder(
      draws.filter((d): d is AnchorDraw => d.t === 'anchor' && !(d.inline.kind === 'anchor' && objectHidden(d.inline.run)))
    );
    const behind = anchors.filter(d => d.inline.kind === 'anchor' && d.inline.behind);
    const behindSet = new Set(behind);
    const front = anchors.filter(d => !behindSet.has(d));
    const lines = draws.filter((d): d is LineDraw => d.t === 'line');
    const byKind = (kind: StoryKind) => lines.filter(d => storyKind(d.story) === kind);
    // The text of a box that sits behind the body (a watermark) is drawn under the body with its box:
    // drawn with the other boxes' text, last, it would cover the words it crosses.
    const boxes = groupLines(byKind(StoryKind.TextBox));
    const under = boxes.filter(g => g.lines.every(d => d.behind));
    const boxText = (groups: typeof boxes): void => {
      if (!groups.length) return;
      this.#closeTo([]);
      for (const g of groups) this.#leaf(g, this.state.roles.role(g.para, g.story, false));
    };
    this.#objects(behind);
    boxText(under);
    this.#artifact(rectsOps(draws.filter(d => d.t === 'rect')));
    for (const g of groupLines(byKind(StoryKind.Running)))
      this.#artifact(
        g.lines.map(d => this.#flatLine(d)),
        'Pagination'
      );
    this.#artifact(draws.map(d => (d.t === 'num' ? numOps(d, this.#painter) : '')));
    for (const g of groupLines(byKind(StoryKind.Body))) this.#bodyGroup(g);
    const notes = groupLines(byKind(StoryKind.Note));
    if (notes.length) this.#notes(notes);
    this.#objects(front);
    boxText(boxes.filter(g => !under.includes(g)));
    this.#push('Q');
  }

  #fillOps(fill: PageFill, base: string): string {
    const { width, height } = this.layout;
    if (fill.kind === 'gradient') return gradientOps(this.state.pdf, this.page, base, fill, width, height);
    if (fill.kind === 'pattern') return '';
    const name = this.#imageResource(fill.src);
    const image = this.state.pictures.get(fill.src);
    return name && image ? pictureOps(name, image.size(), fill.tile, width, height) : '';
  }

  /** A running header or footer line, untagged inside its artifact. */
  #flatLine(d: LineDraw): string {
    const paint = paintLine(this.#painter, d.para, d.line, [], null);
    const ops = [...paint.label, ...paint.text, ...paint.figures.map(f => f.ops)].filter(Boolean);
    return ops.length ? `q ${cm(lineMatrix(d.x, d.y, d.turn, d.rot))} ${ops.join(' ')} Q` : '';
  }

  #objects(list: AnchorDraw[]): void {
    for (const d of list) {
      const ops = anchorOps(d, this.#painter);
      if (!ops) continue;
      const { alt, decorative } = objectAlt(d.inline);
      if (decorative) this.#artifact([ops]);
      else this.state.tags.mark(this.page, StructureType.Figure, { alt }, () => this.#push(ops));
    }
  }

  /** Opens and closes tables, rows, cells and lists so the open elements match `path`. */
  #closeTo(path: { key: string; type: StructureType; scope?: string }[]): void {
    const open = this.state.open;
    let keep = 0;
    while (keep < open.length && keep < path.length && open[keep] === path[keep].key) keep++;
    while (open.length > keep) {
      this.state.tags.end();
      open.pop();
    }
    for (const step of path.slice(keep)) {
      this.state.tags.begin(step.type, step.scope ? { scope: step.scope } : {});
      open.push(step.key);
    }
  }

  #pathOf(role: ParagraphRole): { key: string; type: StructureType; scope?: string }[] {
    const path: { key: string; type: StructureType; scope?: string }[] = [];
    for (const c of role.cells) {
      path.push({ key: `T${c.table}`, type: StructureType.Table });
      path.push({ key: `R${c.table}.${c.row}`, type: StructureType.TableRow });
      path.push({
        key: `C${c.table}.${c.row}.${c.cell}`,
        type: c.header ? StructureType.TableHeader : StructureType.TableData,
        scope: c.header ? 'Column' : undefined,
      });
    }
    if (role.list) path.push({ key: `L${role.list}`, type: StructureType.List });
    return path;
  }

  #bodyGroup(g: LineGroup): void {
    const role = this.state.roles.role(g.para, g.story, hasLabel(g) || this.#continuesList(g));
    this.#closeTo(this.#pathOf(role));
    this.#leaf(g, role);
  }

  /** A list paragraph continued from the page before keeps its list open. */
  #continuesList(g: LineGroup): boolean {
    return (
      g.lines[0].line.start > 0 && this.state.open[this.state.open.length - 1]?.startsWith('L')
    );
  }

  #notes(groups: LineGroup[]): void {
    this.#closeTo([]);
    let story: string | null = null;
    for (const g of groups) {
      if (g.story !== story) {
        if (story) this.state.tags.end();
        this.state.tags.begin(StructureType.Note);
        story = g.story;
      }
      this.#leaf(g, this.state.roles.role(g.para, g.story, false));
    }
    if (story) this.state.tags.end();
  }

  /** Draws a paragraph's lines on this page as one element (its label and figures apart). */
  #leaf(g: LineGroup, role: ParagraphRole): void {
    const { tags, langs } = this.state;
    const links = this.state.roles.links(g.para);
    const text = g.lines
      .map(d => d.line.segs.map(s => (s.kind === 'text' ? s.text : '')).join(''))
      .join(' ');
    const found = langs.textLang(g.para, g.lines[0].line.start, text);
    const lang = found && !sameLanguage(found, this.state.docLang) ? found : null;
    const leafLang = lang ?? this.state.docLang;
    const paints = g.lines.map(d => ({
      d,
      paint: paintLine(this.#painter, g.para, d.line, links, leafLang),
    }));
    const wrap = (pick: (p: LinePaint) => string[]) =>
      paints
        .map(({ d, paint }) => {
          const ops = pick(paint).filter(Boolean);
          return ops.length
            ? `q ${cm(lineMatrix(d.x, d.y, d.turn, d.rot))} ${ops.join(' ')} Q`
            : '';
        })
        .filter(Boolean);
    const label = wrap(p => p.label);
    const body = wrap(p => p.text);
    const options = lang ? { lang } : {};
    if (role.list) {
      tags.begin(StructureType.ListItem);
      if (label.length) tags.mark(this.page, StructureType.Label, {}, () => this.#push(...label));
      if (body.length)
        tags.mark(this.page, StructureType.ListBody, options, () => this.#push(...body));
      tags.end();
    } else if (body.length || label.length) {
      const type = role.heading ? HEADINGS[role.heading - 1] : StructureType.Paragraph;
      tags.mark(this.page, type, options, () => this.#push(...label, ...body));
    }
    for (const { d, paint } of paints) {
      for (const f of paint.figures) {
        if (!f.ops) continue;
        const ops = `q ${cm(lineMatrix(d.x, d.y, d.turn, d.rot))} ${f.ops} Q`;
        if (f.decorative) this.#artifact([ops]);
        else tags.mark(this.page, StructureType.Figure, { alt: f.alt }, () => this.#push(ops));
      }
    }
    this.#links(g, paints, links);
    if (role.story === StoryKind.Body) this.#record(g, role);
  }

  /** Headings for the outline and bookmarks for internal links, at the paragraph's first line. */
  #record(g: LineGroup, role: ParagraphRole): void {
    if (this.state.seen.has(g.para)) return;
    this.state.seen.add(g.para);
    const top = (this.layout.height - g.lines[0].y) * PT;
    if (role.heading) {
      const title = paragraphText(g.para)
        .replace(/[\t\n\u{fffc}]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (title)
        this.state.headings.push({
          title,
          level: role.heading - 1,
          pageIndex: this.pageIndex,
          top,
        });
    }
    for (const name of DocumentRoles.bookmarks(g.para))
      if (!this.state.bookmarks.has(name))
        this.state.bookmarks.set(name, { pageIndex: this.pageIndex, top });
  }

  #links(
    g: LineGroup,
    paints: { d: LineDraw; paint: LinePaint }[],
    spans: readonly LinkSpan[]
  ): void {
    if (!spans.length) return;
    const ctx = this.state.pdf.context;
    const text = paragraphText(g.para);
    const H = this.layout.height;
    for (const span of spans) {
      const rects: number[][] = [];
      for (const { d, paint } of paints) {
        const areas = paint.links.filter(a => a.span === span);
        if (!areas.length) continue;
        const x1 = d.x + Math.min(...areas.map(a => a.x));
        const x2 = d.x + Math.max(...areas.map(a => a.x + a.width));
        rects.push([x1 * PT, (H - d.y - d.line.height) * PT, x2 * PT, (H - d.y) * PT]);
      }
      for (const r of rects) {
        const annot = ctx.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: r.map(v => Math.round(v * 100) / 100),
          Border: [0, 0, 0],
          F: 4,
        });
        if (span.url) annot.set('A', ctx.obj({ S: 'URI', URI: PdfString.of(span.url) }));
        else if (span.anchor) this.state.internalLinks.push({ annot, anchor: span.anchor });
        const ref = ctx.register(annot);
        this.page.addAnnotation(ref);
        const alt = text.slice(span.start, span.end).trim() || span.url || span.anchor || '';
        this.state.tags.annotation(this.page, ref, StructureType.Link, { alt });
      }
    }
  }
}

/** Points internal links at the pages their bookmarks are on, once every page is drawn. */
export function resolveInternalLinks(state: WriterState): void {
  const ctx = state.pdf.context;
  const pages = state.pdf.getPages();
  for (const { annot, anchor } of state.internalLinks) {
    const target = state.bookmarks.get(anchor);
    if (!target) continue;
    annot.set('Dest', ctx.obj([pages[target.pageIndex].ref, 'XYZ', null, target.top, null]));
  }
}
