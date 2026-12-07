import type JSZip from '../lib/jszip/jszip.min.js';
import { DocxError, DocxErrorReason } from './errors';
import type { Relationship } from './package';
import { CT_NS, parseXml } from './xml';

const CT_PATH = '[Content_Types].xml';
const WML = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
const OD = 'application/vnd.openxmlformats-officedocument.';

/** Content types of the parts a relationship type names, by the last segment of the type. */
const BY_RELATIONSHIP: Record<string, string> = {
  officeDocument: `${WML}document.main+xml`,
  styles: `${WML}styles+xml`,
  stylesWithEffects: 'application/vnd.ms-word.stylesWithEffects+xml',
  numbering: `${WML}numbering+xml`,
  settings: `${WML}settings+xml`,
  webSettings: `${WML}webSettings+xml`,
  fontTable: `${WML}fontTable+xml`,
  footnotes: `${WML}footnotes+xml`,
  endnotes: `${WML}endnotes+xml`,
  comments: `${WML}comments+xml`,
  commentsExtended: `${WML}commentsExtended+xml`,
  commentsIds: `${WML}commentsIds+xml`,
  commentsExtensible: `${WML}commentsExtensible+xml`,
  people: `${WML}people+xml`,
  header: `${WML}header+xml`,
  footer: `${WML}footer+xml`,
  glossaryDocument: `${WML}document.glossary+xml`,
  theme: `${OD}theme+xml`,
  'core-properties': 'application/vnd.openxmlformats-package.core-properties+xml',
  'extended-properties': `${OD}extended-properties+xml`,
  'custom-properties': `${OD}custom-properties+xml`,
  customXmlProps: `${OD}customXmlProperties+xml`,
  vbaProject: 'application/vnd.ms-office.vbaProject',
  chart: `${OD}drawingml.chart+xml`,
  diagramData: `${OD}drawingml.diagramData+xml`,
  diagramLayout: `${OD}drawingml.diagramLayout+xml`,
  diagramStyle: `${OD}drawingml.diagramStyle+xml`,
  diagramColors: `${OD}drawingml.diagramColors+xml`,
  diagramDrawing: 'application/vnd.ms-office.drawingml.diagramDrawing+xml',
};

/** Default content types by file extension. */
const BY_EXTENSION: Record<string, string> = {
  rels: 'application/vnd.openxmlformats-package.relationships+xml',
  xml: 'application/xml',
  png: 'image/png',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  emf: 'image/x-emf',
  wmf: 'image/x-wmf',
  svg: 'image/svg+xml',
  bin: 'application/vnd.openxmlformats-officedocument.oleObject',
  odttf: 'application/vnd.openxmlformats-officedocument.obfuscatedFont',
};

/** What the repair reads from the package, through the package's own readers. */
export interface ContentTypesSource {
  text(path: string): Promise<string | null>;
  rels(part: string): Promise<Relationship[]>;
  resolve(part: string, target: string): string;
}

/** The [Content_Types].xml the package opens with; `doc` is the parsed part when it was kept. */
export interface ContentTypesResult {
  rebuilt: boolean;
  text: string;
  doc: Document | null;
}

/**
 * Keeps [Content_Types].xml when it parses; when it is missing, malformed or declares a DTD, writes
 * a clean one built from the parts present and the relationships that name them. Every later save
 * edits this part, so a broken one would fail them all.
 */
export async function repairContentTypes(
  zip: JSZip,
  src: ContentTypesSource
): Promise<ContentTypesResult> {
  const original = await src.text(CT_PATH);
  if (original !== null) {
    try {
      return { rebuilt: false, text: original, doc: parseXml(original) };
    } catch (e) {
      const broken =
        e instanceof DocxError &&
        (e.reason === DocxErrorReason.BadXml || e.reason === DocxErrorReason.UnsafeXml);
      if (!broken) throw e;
    }
  }
  const paths = Object.keys(zip.files).filter(p => !zip.files[p].dir && p !== CT_PATH);
  const overrides = new Map<string, string>();
  const seen = new Set<string>();
  const visit = async (part: string) => {
    if (seen.has(part)) return;
    seen.add(part);
    let rels: Relationship[] = [];
    try {
      rels = await src.rels(part);
    } catch {
      return;
    }
    for (const r of rels) {
      if (r.external) continue;
      const target = src.resolve(part, r.target);
      const type = BY_RELATIONSHIP[r.type.slice(r.type.lastIndexOf('/') + 1)];
      if (type && zip.file(target)) overrides.set(target, type);
      if (zip.file(target)) await visit(target);
    }
  };
  await visit('');
  const extensions = new Set(paths.map(p => p.slice(p.lastIndexOf('.') + 1).toLowerCase()));
  const defaults = [
    'rels',
    'xml',
    ...[...extensions].filter(e => e !== 'rels' && e !== 'xml' && BY_EXTENSION[e]),
  ];
  const attr = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="${CT_NS}">` +
    defaults.map(e => `<Default Extension="${e}" ContentType="${BY_EXTENSION[e]}"/>`).join('') +
    [...overrides]
      .map(([p, t]) => `<Override PartName="/${attr(p)}" ContentType="${t}"/>`)
      .join('') +
    '</Types>';
  zip.file(CT_PATH, xml);
  return { rebuilt: true, text: xml, doc: null };
}
