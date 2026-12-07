/**
 * What each paragraph is in the document's logical structure: heading level, list membership and
 * the table cells around it, read from the document model, so the tags follow the document and
 * not the look of the page. Links and bookmarks inside paragraphs are found here too.
 */
import type { DocxDocument } from '../document';
import { type Block, inlineLength, type Paragraph, type Table, type Wrap } from '../model';
import { attr, child } from '../xml';
import { StoryKind } from './pdf-text-export.enum';
import type { CellPlace, LinkSpan, ParagraphRole } from './pdf-text-export.types';

const MAX_HEADING = 6;
const ON = new Set(['1', 'true', 'on']);
const SAFE_URL = /^(https?:|mailto:|tel:)/i;

/** The story kind of a layout story key: null for the body, `part:` headers and footers, `fn:`/`en:` notes, `tb:` text boxes. */
export function storyKind(story: string | null): StoryKind {
  if (!story) return StoryKind.Body;
  if (story.startsWith('part:')) return StoryKind.Running;
  if (/^(fn|en):/.test(story)) return StoryKind.Note;
  return StoryKind.TextBox;
}

/** Whether the row repeats as a header row, or is the first row of a table styled with one. */
function headerRow(t: Table, index: number): boolean {
  const own = child(t.rows[index]?.trPr ?? null, 'tblHeader');
  if (own) return ON.has(attr(own, 'val') ?? '1');
  if (t.rows.some(r => child(r.trPr, 'tblHeader'))) return false;
  if (index !== 0 || t.rows.length < 2) return false;
  const look = child(t.tblPr, 'tblLook');
  if (!look) return false;
  const first = attr(look, 'firstRow');
  if (first !== null) return ON.has(first);
  return (parseInt(attr(look, 'val') ?? '0', 16) & 0x20) !== 0;
}

export class DocumentRoles {
  readonly #cells = new Map<Paragraph, CellPlace[]>();

  constructor(
    private readonly doc: DocxDocument,
    private readonly headingLevel: (p: Paragraph) => number | null
  ) {
    this.#walk(doc.body, []);
  }

  #walk(blocks: Block[], cells: CellPlace[]): void {
    for (const b of blocks) {
      if (b.type === 'p') {
        if (cells.length) this.#cells.set(b, cells);
      } else if (b.type === 'tbl') {
        b.rows.forEach((row, r) =>
          row.cells.forEach((cell, c) =>
            this.#walk(cell.blocks, [
              ...cells,
              { table: b.id, row: r, cell: c, header: headerRow(b, r) },
            ])
          )
        );
      }
    }
  }

  role(p: Paragraph, story: string | null, listed: boolean): ParagraphRole {
    const kind = storyKind(story);
    const level = kind === StoryKind.Body ? this.headingLevel(p) : null;
    const numId = attr(child(child(p.pPr, 'numPr'), 'numId'), 'val');
    return {
      story: kind,
      heading: level === null ? null : Math.min(level + 1, MAX_HEADING),
      list: listed && level === null ? (numId ?? 'list') : null,
      cells: this.#cells.get(p) ?? [],
    };
  }

  /** Hyperlinks of a paragraph with where they point: safe external addresses or bookmarks. */
  links(p: Paragraph): LinkSpan[] {
    const out: LinkSpan[] = [];
    let at = 0;
    for (const inline of p.inlines) {
      const len = inlineLength(inline);
      const link = linkWrap(inline.wrap);
      if (link && len) {
        const id = link.el.getAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'id'
        );
        const target = id ? this.doc.linkTarget(id) : null;
        const url = target && SAFE_URL.test(target) ? target : null;
        const anchor = attr(link.el, 'anchor');
        const last = out[out.length - 1];
        if (last && last.end === at && last.url === url && last.anchor === anchor) last.end += len;
        else if (url || anchor) out.push({ start: at, end: at + len, url, anchor });
      }
      at += len;
    }
    return out;
  }

  /** Names of the bookmarks that start in a paragraph. */
  static bookmarks(p: Paragraph): string[] {
    return p.inlines
      .filter(i => i.kind === 'hidden' && i.el.localName === 'bookmarkStart')
      .map(i => (i.kind === 'hidden' ? (attr(i.el, 'name') ?? '') : ''))
      .filter(Boolean);
  }
}

function linkWrap(w: Wrap | null): Wrap | null {
  for (let x = w; x; x = x.parent) if (x.el.localName === 'hyperlink') return x;
  return null;
}
