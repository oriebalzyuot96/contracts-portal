import type JSZip from '../lib/jszip/jszip.min.js';
import { partText } from './package-zip';

const TWIPS: Record<string, number> = { pt: 20, in: 1440, cm: 1440 / 2.54, mm: 144 / 2.54 };

/** ISO 29500 Strict namespaces and the Transitional ones they are rewritten to. */
const STRICT_NAMESPACES = new Map<string, string>([
  [
    'http://purl.oclc.org/ooxml/wordprocessingml/main',
    'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  ],
  [
    'http://purl.oclc.org/ooxml/officeDocument/relationships',
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  ],
  [
    'http://purl.oclc.org/ooxml/officeDocument/math',
    'http://schemas.openxmlformats.org/officeDocument/2006/math',
  ],
  [
    'http://purl.oclc.org/ooxml/drawingml/main',
    'http://schemas.openxmlformats.org/drawingml/2006/main',
  ],
  [
    'http://purl.oclc.org/ooxml/drawingml/picture',
    'http://schemas.openxmlformats.org/drawingml/2006/picture',
  ],
  [
    'http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing',
    'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  ],
  [
    'http://purl.oclc.org/ooxml/officeDocument/extendedProperties',
    'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties',
  ],
  [
    'http://purl.oclc.org/ooxml/officeDocument/docPropsVTypes',
    'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes',
  ],
  [
    'http://purl.oclc.org/ooxml/officeDocument/sharedTypes',
    'http://schemas.openxmlformats.org/officeDocument/2006/sharedTypes',
  ],
  [
    'http://purl.oclc.org/ooxml/officeDocument/customXml',
    'http://schemas.openxmlformats.org/officeDocument/2006/customXml',
  ],
]);
const STRICT_NAMESPACE = new RegExp(
  [...STRICT_NAMESPACES.keys()].map(uri => uri.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|'),
  'g'
);

/**
 * ISO 29500 Strict uses its own namespaces; the package is rewritten to Transitional names on open.
 * `rootRels` is the text of the root relationships part. Returns true for a Strict package.
 */
export async function normalizeStrict(zip: JSZip, rootRels: string | null): Promise<boolean> {
  if (!rootRels?.includes('purl.oclc.org')) return false;
  const paths = Object.keys(zip.files).filter(p => /\.(xml|rels)$/.test(p));
  for (const path of paths) {
    const original = await partText(zip.file(path)!);
    const text = original
      .replace(STRICT_NAMESPACE, uri => STRICT_NAMESPACES.get(uri)!)
      // Strict writes lengths with units and percentages as text; Transitional uses twips and fiftieths.
      .replace(
        /( w:[A-Za-z]+=")(-?[\d.]+)(pt|in|cm|mm)"/g,
        (_, a, n, unit) => `${a}${Math.round(+n * TWIPS[unit])}"`
      )
      .replace(/( w:w=")([\d.]+)%"/g, (_, a, n) => `${a}${Math.round(+n * 50)}"`)
      .replace(/ w:conformance="strict"/, '');
    if (text !== original) zip.file(path, text);
  }
  return true;
}
