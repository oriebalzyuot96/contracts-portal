/** File extensions of the picture types the export formats can embed. */
export const PICTURE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
};

/** A media type a web page may embed as a picture's data: URL. */
export const IMAGE_MEDIA_TYPE = /^image\/[a-z0-9.+-]+$/i;

/** Word's default distance of the header and footer from the page edge (w:header, w:footer). */
export const HEADER_EDGE_TWIPS = 708;

export const ODT_HORIZONTAL_POS: Record<string, string> = { left: 'left', center: 'center', right: 'right', inside: 'left', outside: 'right' };
export const ODT_VERTICAL_POS: Record<string, string> = { top: 'top', center: 'middle', bottom: 'bottom', inside: 'top', outside: 'bottom' };
export const ODT_HORIZONTAL_REL: Record<string, string> = { page: 'page', margin: 'page-content', leftMargin: 'page-start-margin', rightMargin: 'page-end-margin' };
export const ODT_VERTICAL_REL: Record<string, string> = { page: 'page', margin: 'page-content', topMargin: 'page', bottomMargin: 'page' };

/** Style name prefixes of the automatic styles in content.xml and in styles.xml, which must not clash. */
export const ODT_CONTENT_PREFIX = '';
export const ODT_MASTER_PREFIX = 'M';

export const ODT_NS =
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" ' +
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" ' +
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" ' +
  'xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" ' +
  'xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.3"';
