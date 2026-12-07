/**
 * The flow as XHTML: well-formed, so the same markup is a web page and an EPUB chapter. Styles
 * are inline per run and paragraph, so the page needs no stylesheet to look like the document.
 */
import { IMAGE_MEDIA_TYPE as IMAGE_TYPE } from './export.constants';
import { FlowAlign, FlowBlock, FlowDocument, FlowInline, FlowParagraph, FlowPicture, FlowTable, flowText } from './flow';

const XML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escapeXml = (s: string) => s.replace(/[&<>"]/g, c => XML_ESCAPES[c]);

/** How a picture is referenced from the page: a file path in an EPUB, a data: URL in a web page. */
export type PictureHref = (id: number) => string | null;

const CSS_ALIGN: Record<FlowAlign, string> = {
  [FlowAlign.Start]: 'start',
  [FlowAlign.End]: 'end',
  [FlowAlign.Center]: 'center',
  [FlowAlign.Justify]: 'justify',
};

const cssColor = (c: string | null): string | null => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : null);

/** A picture behind the text of a header or footer is a watermark: shown once, mid-window, under the text. */
function pictureXhtml(i: FlowPicture, href: PictureHref, band: boolean): string {
  const src = href(i.id);
  if (!src) return '';
  const watermark = band && i.behind ? ` class="watermark${i.behind.washout ? ' washout' : ''}"` : '';
  return `<img${watermark} src="${escapeXml(src)}" alt="${escapeXml(i.alt)}" style="width:${Math.round(i.widthPx) || 0}px;max-width:100%;height:auto"/>`;
}

function inlineXhtml(i: FlowInline, href: PictureHref, band: boolean): string {
  if (i.kind === 'break') return '<br/>';
  if (i.kind === 'mark') return '';
  if (i.kind === 'tab') return ' ';
  if (i.kind === 'picture') return pictureXhtml(i, href, band);
  const css: string[] = [];
  const color = cssColor(i.color);
  const background = cssColor(i.background);
  if (color) css.push(`color:${color}`);
  if (background) css.push(`background:${background}`);
  const font = (i.font ?? '').replace(/['"\\;:{}<>()]/g, '').trim();
  if (font) css.push(`font-family:'${font}'`);
  css.push(`font-size:${Number(i.sizePt) || 11}pt`);
  let text = escapeXml(i.text);
  if (i.bold) text = `<b>${text}</b>`;
  if (i.italic) text = `<i>${text}</i>`;
  if (i.underline) text = `<u>${text}</u>`;
  if (i.strike) text = `<s>${text}</s>`;
  if (i.vertAlign) text = `<${i.vertAlign === 'superscript' ? 'sup' : 'sub'}>${text}</${i.vertAlign === 'superscript' ? 'sup' : 'sub'}>`;
  return `<span style="${escapeXml(css.join(';'))}">${text}</span>`;
}

function paragraphXhtml(p: FlowParagraph, href: PictureHref, band: boolean): string {
  const tag = p.heading ? `h${p.heading}` : 'p';
  const css = [`text-align:${CSS_ALIGN[p.align]}`];
  if (p.indentPt) css.push(`margin-inline-start:${Number(p.indentPt) || 0}pt`);
  if (p.pageBreakBefore) css.push('break-before:page');
  const label = p.label ? `<span class="label">${escapeXml(p.label)}</span> ` : '';
  const body = p.inlines.map(i => inlineXhtml(i, href, band)).join('') || '<br/>';
  return `<${tag} dir="${p.rtl ? 'rtl' : 'ltr'}" style="${css.join(';')}">${label}${body}</${tag}>`;
}

function tableXhtml(t: FlowTable, href: PictureHref, band: boolean): string {
  const rows = t.rows
    .map(r => {
      const cell = r.header ? 'th' : 'td';
      return `<tr>${r.cells.map(c => `<${cell}${c.span > 1 ? ` colspan="${c.span}"` : ''}>${blocksXhtml(c.blocks, href, band)}</${cell}>`).join('')}</tr>`;
    })
    .join('');
  return `<table dir="${t.rtl ? 'rtl' : 'ltr'}">${rows}</table>`;
}

/** `band` is true for the blocks of a header or footer. */
export function blocksXhtml(blocks: FlowBlock[], href: PictureHref, band = false): string {
  return blocks.map(b => (b.type === 'p' ? paragraphXhtml(b, href, band) : tableXhtml(b, href, band))).join('\n');
}

export const PAGE_CSS =
  'body{margin:2em auto;max-width:48em;padding:0 1em;line-height:1.5}' +
  'table{border-collapse:collapse;width:100%;margin:.5em 0}td,th{border:1px solid #999;padding:4px 6px;vertical-align:top}' +
  'td>p,th>p{margin:0}.label{display:inline-block;min-width:1.5em}img{vertical-align:middle}' +
  'header{border-bottom:1px solid #ccc;margin-bottom:1em}footer{border-top:1px solid #ccc;margin-top:1em}' +
  '.watermark{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:-1;pointer-events:none}.washout{opacity:.3}';

function pageXhtml(flow: FlowDocument, title: string, body: string, css: string): string {
  const lang = escapeXml(flow.lang);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n' +
    `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}" dir="${flow.rtl ? 'rtl' : 'ltr'}">` +
    `<head><meta charset="UTF-8"/><title>${escapeXml(title || flow.title || 'Document')}</title>${css}</head>` +
    `<body>\n${body}\n</body></html>`
  );
}

/** A complete XHTML page for `blocks`. */
export function xhtmlPage(flow: FlowDocument, title: string, blocks: FlowBlock[], href: PictureHref, css = `<style>${PAGE_CSS}</style>`): string {
  return pageXhtml(flow, title, blocksXhtml(blocks, href), css);
}

function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** One self-contained web page with the default header and footer: pictures are embedded as data: URLs. */
export function documentHtml(flow: FlowDocument): string {
  const urls = new Map<number, string | null>();
  const href: PictureHref = id => {
    let url = urls.get(id);
    if (url === undefined) {
      const pic = flow.pictures[id];
      url = pic && IMAGE_TYPE.test(pic.type) ? `data:${pic.type};base64,${base64(pic.bytes)}` : null;
      urls.set(id, url);
    }
    return url;
  };
  const header = flow.header.length ? `<header>\n${blocksXhtml(flow.header, href, true)}\n</header>\n` : '';
  const footer = flow.footer.length ? `\n<footer>\n${blocksXhtml(flow.footer, href, true)}\n</footer>` : '';
  return pageXhtml(flow, flow.title, `${header}<main>\n${blocksXhtml(flow.blocks, href)}\n</main>${footer}`, `<style>${PAGE_CSS}</style>`);
}

/** The text of the document, a paragraph a line, tables a row a line with cells split by tabs. */
export function documentText(flow: FlowDocument): string {
  const lines: string[] = [];
  const walk = (blocks: FlowBlock[]) => {
    for (const b of blocks) {
      if (b.type === 'p') lines.push(flowText(b));
      else for (const r of b.rows) lines.push(r.cells.map(c => c.blocks.map(x => (x.type === 'p' ? flowText(x) : '')).join(' ')).join('\t'));
    }
  };
  walk(flow.blocks);
  return lines.join('\r\n');
}

/** Picture types that are compressed already, so a zip stores them as they are. */
export const PACKED_IMAGES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
