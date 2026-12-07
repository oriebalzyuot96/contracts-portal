/**
 * The flow as an OpenDocument Text file (ODF 1.3), for LibreOffice and Collabora. Each distinct
 * run look and paragraph look becomes one automatic style, so a long contract stays small.
 * The default header and footer go on the master page in styles.xml, comments become annotations.
 * `mimetype` is stored first and uncompressed, as the ODF package format requires.
 */
import { loadZip } from '../zip';
import {
  ODT_CONTENT_PREFIX,
  ODT_HORIZONTAL_POS,
  ODT_HORIZONTAL_REL,
  ODT_MASTER_PREFIX,
  ODT_NS as NS,
  ODT_VERTICAL_POS,
  ODT_VERTICAL_REL,
} from './export.constants';
import type { FlowBehindText, OdtPicture } from './export.types';
import { FlowAlign, FlowBlock, FlowComment, FlowDocument, FlowInline, FlowMark, FlowParagraph, FlowPicture, FlowRun } from './flow';
import { escapeXml, PACKED_IMAGES } from './html-write';
import { odtStyles } from './odt-styles';

const PX_PER_CM = 96 / 2.54;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/;

const FO_ALIGN: Record<FlowAlign, string> = {
  [FlowAlign.Start]: 'start',
  [FlowAlign.End]: 'end',
  [FlowAlign.Center]: 'center',
  [FlowAlign.Justify]: 'justify',
};

const cm = (px: number) => (px / PX_PER_CM).toFixed(3);

/** Hands out one style name per distinct property set. */
class StylePool {
  private readonly names = new Map<string, string>();
  readonly xml: string[] = [];
  constructor(private readonly prefix: string) {}

  name(key: string, make: (name: string) => string): string {
    let n = this.names.get(key);
    if (!n) {
      n = `${this.prefix}${this.names.size + 1}`;
      this.names.set(key, n);
      this.xml.push(make(n));
    }
    return n;
  }
}

/** The pictures of the whole package, shared by content.xml and styles.xml. */
class OdtPictures {
  readonly list: OdtPicture[] = [];
  private readonly paths = new Map<number, string>();
  private frames = 0;

  constructor(private readonly flow: FlowDocument) {}

  path(id: number): string | null {
    const known = this.paths.get(id);
    if (known) return known;
    const pic = this.flow.pictures[id];
    if (!pic) return null;
    const path = `Pictures/picture${id + 1}.${pic.ext}`;
    this.paths.set(id, path);
    this.list.push({ path, type: pic.type, bytes: pic.bytes });
    return path;
  }

  frameName(): string {
    return `Picture${++this.frames}`;
  }
}

class OdtWriter {
  private readonly runs: StylePool;
  private readonly paras: StylePool;
  private readonly graphics: StylePool;
  private readonly fonts = new Set<string>();
  private readonly annotated = new Set<number>();
  private readonly ranged = new Set<number>();

  constructor(
    private readonly comments: FlowComment[],
    private readonly pictures: OdtPictures,
    prefix: string
  ) {
    this.runs = new StylePool(`${prefix}T`);
    this.paras = new StylePool(`${prefix}P`);
    this.graphics = new StylePool(`${prefix}Fr`);
  }

  fontDecls(): string {
    return [...this.fonts].map(f => `<style:font-face style:name="${escapeXml(f)}" svg:font-family="'${escapeXml(f)}'"/>`).join('');
  }

  automaticStyles(): string {
    return this.paras.xml.join('') + this.runs.xml.join('') + this.graphics.xml.join('');
  }

  blocks(blocks: FlowBlock[]): string {
    return blocks
      .map(b => {
        if (b.type === 'p') return this.paragraph(b);
        const cols = Math.max(1, ...b.rows.map(r => r.cells.reduce((n, c) => n + c.span, 0)));
        const rows = b.rows
          .map(r => {
            const cells = r.cells
              .map(c => {
                const inner = this.blocks(c.blocks) || '<text:p/>';
                const covered = '<table:covered-table-cell/>'.repeat(c.span - 1);
                return `<table:table-cell${c.span > 1 ? ` table:number-columns-spanned="${c.span}"` : ''} office:value-type="string">${inner}</table:table-cell>${covered}`;
              })
              .join('');
            return `<table:table-row>${cells}</table:table-row>`;
          })
          .join('');
        return `<table:table><table:table-column table:number-columns-repeated="${cols}"/>${rows}</table:table>`;
      })
      .join('');
  }

  private paragraph(p: FlowParagraph): string {
    const key = `${p.align}|${p.rtl}|${p.indentPt}|${p.pageBreakBefore}|${p.heading}`;
    const style = this.paras.name(key, n => {
      const props = [
        `fo:text-align="${FO_ALIGN[p.align]}"`,
        `style:writing-mode="${p.rtl ? 'rl-tb' : 'lr-tb'}"`,
        p.indentPt ? `fo:margin-${p.rtl ? 'right' : 'left'}="${p.indentPt}pt"` : '',
        p.pageBreakBefore ? 'fo:break-before="page"' : '',
      ].join(' ');
      const parent = p.heading ? ` style:parent-style-name="Heading_20_${p.heading}"` : '';
      return `<style:style style:name="${n}" style:family="paragraph"${parent}><style:paragraph-properties ${props}/></style:style>`;
    });
    const label = p.label ? `${escapeXml(p.label)}<text:tab/>` : '';
    const body = label + p.inlines.map(i => this.inline(i)).join('');
    return p.heading
      ? `<text:h text:style-name="${style}" text:outline-level="${p.heading}">${body}</text:h>`
      : `<text:p text:style-name="${style}">${body}</text:p>`;
  }

  private inline(i: FlowInline): string {
    if (i.kind === 'break') return '<text:line-break/>';
    if (i.kind === 'mark') return this.mark(i.mark);
    if (i.kind === 'tab') return '<text:tab/>';
    if (i.kind === 'picture') return this.picture(i);
    return `<text:span text:style-name="${this.runStyle(i)}">${this.text(i.text)}</text:span>`;
  }

  private picture(i: FlowPicture): string {
    const path = this.pictures.path(i.id);
    if (!path) return '';
    const place = i.behind ? this.behind(i.behind) : 'text:anchor-type="as-char"';
    return (
      `<draw:frame draw:name="${this.pictures.frameName()}" ${place} svg:width="${cm(i.widthPx)}cm" svg:height="${cm(i.heightPx)}cm">` +
      `<draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>` +
      (i.alt ? `<svg:desc>${escapeXml(i.alt)}</svg:desc>` : '') +
      '</draw:frame>'
    );
  }

  /** A picture behind the text (a watermark): anchored to its paragraph, placed as the anchor says, the text running over it. */
  private behind(b: FlowBehindText): string {
    const hPos = b.h.align ? (ODT_HORIZONTAL_POS[b.h.align] ?? 'center') : 'from-left';
    const vPos = b.v.align ? (ODT_VERTICAL_POS[b.v.align] ?? 'middle') : 'from-top';
    const hRel = ODT_HORIZONTAL_REL[b.h.from] ?? 'paragraph';
    const vRel = ODT_VERTICAL_REL[b.v.from] ?? 'paragraph';
    const style = this.graphics.name(
      [hPos, hRel, vPos, vRel, b.washout].join('|'),
      n =>
        `<style:style style:name="${n}" style:family="graphic"><style:graphic-properties style:wrap="run-through" style:run-through="background" ` +
        `style:horizontal-pos="${hPos}" style:horizontal-rel="${hRel}" style:vertical-pos="${vPos}" style:vertical-rel="${vRel}"${b.washout ? ' draw:color-mode="watermark"' : ''}/></style:style>`
    );
    const x = hPos === 'from-left' ? ` svg:x="${cm(b.h.offsetPx ?? 0)}cm"` : '';
    const y = vPos === 'from-top' ? ` svg:y="${cm(b.v.offsetPx ?? 0)}cm"` : '';
    return `draw:style-name="${style}" text:anchor-type="paragraph" draw:z-index="0"${x}${y}`;
  }

  /**
   * A comment with a range is written where the range starts and closed with annotation-end; one
   * with only a reference is written at the reference.
   */
  private mark(m: FlowMark): string {
    if (m.type !== 'commentStart' && m.type !== 'commentEnd' && m.type !== 'commentRef') return '';
    const comment = this.comments[m.index];
    if (!comment) return '';
    const name = `__Annotation__${m.index + 1}`;
    if (m.type === 'commentEnd') {
      if (!this.ranged.has(m.index)) return '';
      this.ranged.delete(m.index);
      return `<office:annotation-end office:name="${name}"/>`;
    }
    if (this.annotated.has(m.index)) return '';
    this.annotated.add(m.index);
    if (m.type === 'commentStart') this.ranged.add(m.index);
    const date = ISO_DATE.test(comment.date) ? `<dc:date>${comment.date}</dc:date>` : '';
    const paragraphs = comment.paragraphs.map(t => `<text:p>${this.text(t)}</text:p>`).join('') || '<text:p/>';
    const named = m.type === 'commentStart' ? ` office:name="${name}"` : '';
    return `<office:annotation${named}><dc:creator>${escapeXml(comment.author)}</dc:creator>${date}${paragraphs}</office:annotation>`;
  }

  /** ODF collapses runs of spaces, so the second and later spaces are written as text:s. */
  private text(s: string): string {
    return escapeXml(s).replace(/ {2,}/g, m => ` <text:s text:c="${m.length - 1}"/>`);
  }

  private runStyle(r: FlowRun): string {
    if (r.font) this.fonts.add(r.font);
    const key = [r.bold, r.italic, r.underline, r.strike, r.color, r.background, r.sizePt, r.font, r.vertAlign, r.rtl].join('|');
    return this.runs.name(key, n => {
      const both = (prop: string, v: string) => `fo:${prop}="${v}" style:${prop}-complex="${v}" style:${prop}-asian="${v}"`;
      const props = [
        r.font ? `style:font-name="${escapeXml(r.font)}" style:font-name-complex="${escapeXml(r.font)}"` : '',
        `fo:font-size="${r.sizePt}pt" style:font-size-complex="${r.sizePt}pt"`,
        r.bold ? both('font-weight', 'bold') : '',
        r.italic ? both('font-style', 'italic') : '',
        r.underline ? 'style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"' : '',
        r.strike ? 'style:text-line-through-style="solid"' : '',
        r.color ? `fo:color="${escapeXml(r.color)}"` : '',
        r.background ? `fo:background-color="${escapeXml(r.background)}"` : '',
        r.vertAlign ? `style:text-position="${r.vertAlign === 'superscript' ? 'super' : 'sub'} 58%"` : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<style:style style:name="${n}" style:family="text"><style:text-properties ${props}/></style:style>`;
    });
  }
}

export async function documentOdt(flow: FlowDocument, now = new Date()): Promise<Blob> {
  const pictures = new OdtPictures(flow);
  const body = new OdtWriter(flow.comments ?? [], pictures, ODT_CONTENT_PREFIX);
  const text = body.blocks(flow.blocks);
  const content =
    `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}>` +
    `<office:font-face-decls>${body.fontDecls()}</office:font-face-decls>` +
    `<office:automatic-styles>${body.automaticStyles()}</office:automatic-styles>` +
    `<office:body><office:text>${text}</office:text></office:body></office:document-content>`;
  const master = new OdtWriter([], pictures, ODT_MASTER_PREFIX);
  const header = master.blocks(flow.header);
  const footer = master.blocks(flow.footer);
  const styles = odtStyles(flow.page, { fonts: master.fontDecls(), automatic: master.automaticStyles(), header, footer });
  const JSZip = await loadZip();
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
  zip.file('content.xml', content);
  zip.file('styles.xml', styles);
  zip.file(
    'meta.xml',
    `<?xml version="1.0" encoding="UTF-8"?><office:document-meta ${NS}><office:meta>` +
      `<dc:title>${escapeXml(flow.title)}</dc:title><dc:language>${flow.lang}</dc:language>` +
      `<meta:creation-date>${now.toISOString()}</meta:creation-date></office:meta></office:document-meta>`
  );
  for (const p of pictures.list) zip.file(p.path, p.bytes, { compression: PACKED_IMAGES.has(p.type) ? 'STORE' : 'DEFLATE' });
  zip.file(
    'META-INF/manifest.xml',
    '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">' +
      '<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/>' +
      ['content.xml', 'styles.xml', 'meta.xml'].map(f => `<manifest:file-entry manifest:full-path="${f}" manifest:media-type="text/xml"/>`).join('') +
      pictures.list.map(p => `<manifest:file-entry manifest:full-path="${p.path}" manifest:media-type="${escapeXml(p.type)}"/>`).join('') +
      '</manifest:manifest>'
  );
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.oasis.opendocument.text', compression: 'DEFLATE' });
}
