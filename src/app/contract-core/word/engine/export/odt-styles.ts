/**
 * styles.xml of the ODT package: the heading styles, and the default master page with the page
 * size and margins and the document's default header and footer.
 */
import { type PageGeometry, TWIPS_PER_CM } from '../page-setup';
import { HEADER_EDGE_TWIPS, ODT_NS } from './export.constants';
import type { OdtMasterStories } from './export.types';

const HEADING_SIZES = [18, 16, 14, 13, 12, 12];

const cm = (twips: number) => `${(Math.max(0, twips) / TWIPS_PER_CM).toFixed(3)}cm`;

const HEADINGS =
  '<style:style style:name="Standard" style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.2cm"/></style:style>' +
  HEADING_SIZES.map(
    (size, i) =>
      `<style:style style:name="Heading_20_${i + 1}" style:display-name="Heading ${i + 1}" style:family="paragraph" style:parent-style-name="Standard" style:default-outline-level="${i + 1}">` +
      '<style:paragraph-properties fo:margin-top="0.4cm" fo:keep-with-next="always"/>' +
      `<style:text-properties fo:font-weight="bold" style:font-weight-complex="bold" fo:font-size="${size}pt" style:font-size-complex="${size}pt"/></style:style>`
  ).join('');

/**
 * Word measures the body from the page edge and the header from the page edge too; ODF puts the
 * header inside the page margin, so with a header the page margin becomes the header distance and
 * the header grows to where Word starts the body.
 */
function pageLayout(g: PageGeometry, header: boolean, footer: boolean): string {
  const top = header ? Math.min(g.top, HEADER_EDGE_TWIPS) : g.top;
  const bottom = footer ? Math.min(g.bottom, HEADER_EDGE_TWIPS) : g.bottom;
  const band = (edge: 'header' | 'footer', margin: number) =>
    `<style:${edge}-style><style:header-footer-properties fo:min-height="${cm(margin - HEADER_EDGE_TWIPS)}" fo:margin-${edge === 'header' ? 'bottom' : 'top'}="0cm" style:dynamic-spacing="true"/></style:${edge}-style>`;
  return (
    '<style:page-layout style:name="pm1">' +
    `<style:page-layout-properties fo:page-width="${cm(g.width)}" fo:page-height="${cm(g.height)}" style:print-orientation="${g.landscape ? 'landscape' : 'portrait'}" ` +
    `fo:margin-top="${cm(top)}" fo:margin-bottom="${cm(bottom)}" fo:margin-left="${cm(g.left)}" fo:margin-right="${cm(g.right)}"/>` +
    (header ? band('header', g.top) : '<style:header-style/>') +
    (footer ? band('footer', g.bottom) : '<style:footer-style/>') +
    '</style:page-layout>'
  );
}

export function odtStyles(page: PageGeometry, stories: OdtMasterStories): string {
  const header = stories.header ? `<style:header>${stories.header}</style:header>` : '';
  const footer = stories.footer ? `<style:footer>${stories.footer}</style:footer>` : '';
  return (
    `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${ODT_NS}>` +
    `<office:font-face-decls>${stories.fonts}</office:font-face-decls>` +
    `<office:styles>${HEADINGS}</office:styles>` +
    `<office:automatic-styles>${pageLayout(page, !!header, !!footer)}${stories.automatic}</office:automatic-styles>` +
    `<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1">${header}${footer}</style:master-page></office:master-styles>` +
    '</office:document-styles>'
  );
}
