/**
 * The flow as an EPUB 3 book: one XHTML chapter per Heading 1, a navigation document from the
 * headings, and the pictures as files. `mimetype` is stored first and uncompressed, as the
 * OCF container format requires.
 */
import { loadZip } from '../zip';
import { chapters, FlowDocument, flowText } from './flow';
import { escapeXml, PACKED_IMAGES, PAGE_CSS, xhtmlPage } from './html-write';

const CONTAINER =
  '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">' +
  '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';

export async function documentEpub(flow: FlowDocument, now = new Date()): Promise<Blob> {
  const JSZip = await loadZip();
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  zip.file('META-INF/container.xml', CONTAINER);
  zip.file('OEBPS/style.css', PAGE_CSS);

  const pics = flow.pictures.map((p, i) => (p ? { path: `images/picture${i + 1}.${p.ext}`, ...p } : null));
  for (const p of pics) if (p) zip.file(`OEBPS/${p.path}`, p.bytes, { compression: PACKED_IMAGES.has(p.type) ? 'STORE' : 'DEFLATE' });
  const href = (id: number) => pics[id]?.path ?? null;
  const css = '<link rel="stylesheet" href="style.css"/>';

  const parts = chapters(flow);
  parts.forEach((c, i) => zip.file(`OEBPS/chapter${i + 1}.xhtml`, xhtmlPage(flow, c.title, c.blocks, href, css)));

  const toc = parts
    .map((c, i) => {
      const first = c.blocks.find(b => b.type === 'p');
      const title = c.title || (first?.type === 'p' ? flowText(first).slice(0, 80) : '') || `${i + 1}`;
      return `<li><a href="chapter${i + 1}.xhtml">${escapeXml(title)}</a></li>`;
    })
    .join('');
  zip.file(
    'OEBPS/nav.xhtml',
    '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n' +
      `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${flow.lang}" dir="${flow.rtl ? 'rtl' : 'ltr'}">` +
      `<head><meta charset="UTF-8"/><title>${escapeXml(flow.title || 'Contents')}</title></head>` +
      `<body><nav epub:type="toc" id="toc"><ol>${toc}</ol></nav></body></html>`
  );

  const id = `urn:uuid:${crypto.randomUUID()}`;
  const modified = now.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="style.css" media-type="text/css"/>',
    ...parts.map((_, i) => `<item id="c${i + 1}" href="chapter${i + 1}.xhtml" media-type="application/xhtml+xml"/>`),
    ...pics.flatMap((p, i) => (p ? [`<item id="p${i + 1}" href="${p.path}" media-type="${p.type}"/>`] : [])),
  ].join('');
  const spine = parts.map((_, i) => `<itemref idref="c${i + 1}"/>`).join('');
  zip.file(
    'OEBPS/content.opf',
    '<?xml version="1.0" encoding="UTF-8"?>' +
      `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${flow.lang}" dir="${flow.rtl ? 'rtl' : 'ltr'}">` +
      '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">' +
      `<dc:identifier id="bookid">${id}</dc:identifier><dc:title>${escapeXml(flow.title || 'Document')}</dc:title>` +
      `<dc:language>${flow.lang}</dc:language><meta property="dcterms:modified">${modified}</meta></metadata>` +
      `<manifest>${manifest}</manifest><spine page-progression-direction="${flow.rtl ? 'rtl' : 'ltr'}">${spine}</spine></package>`
  );
  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
}
