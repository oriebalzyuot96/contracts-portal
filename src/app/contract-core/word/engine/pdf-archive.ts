/**
 * PDF/A-2 from the editor's export: XMP metadata matching the document information (with the
 * pdfaid identification), an sRGB output intent, a file identifier, no object streams, /Lang from
 * the document's own language, and bookmarks from its headings.
 *
 * The text export (pdf-text-export/) writes tagged text with embedded subset fonts carrying
 * ToUnicode and CIDSet; the image export has no text. Both claim conformance B, the PDF/A-2b the
 * export menu names. Neither is run through an external validator here; checkPdfa covers the
 * rules it lists.
 */
import type { PdfDocument, PdfRef } from '@contract-core/pdf-library';
import { PdfaLevel } from './pdf-text-export/pdf-text-export.enum';

export interface OutlineEntry {
  title: string;
  /** 0 for Heading 1. */
  level: number;
  /** 1-based page. */
  page: number;
}

export interface ArchiveMeta {
  title: string;
  author: string;
  /** BCP 47 language of the document, such as ar or en. */
  lang?: string;
}

export const PDFA_PART = 2;
export const PDFA_CONFORMANCE = PdfaLevel.B;

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const be16 = (n: number) => [(n >>> 8) & 255, n & 255];
const ascii = (s: string) => Array.from(s, c => c.charCodeAt(0) & 127);
const s15 = (v: number) => be32(Math.round(v * 65536) | 0);

/**
 * A small ICC v2 display profile for sRGB (D50-adapted primaries, gamma 2.2 curves): enough for
 * an output intent, which only has to name the colour space the page pictures are in.
 */
export function srgbIccProfile(): Uint8Array {
  const pad4 = (b: number[]) => {
    while (b.length % 4) b.push(0);
    return b;
  };
  const xyz = (x: number, y: number, z: number) => [
    ...ascii('XYZ '),
    0,
    0,
    0,
    0,
    ...s15(x),
    ...s15(y),
    ...s15(z),
  ];
  const desc = (text: string) =>
    pad4([
      ...ascii('desc'),
      0,
      0,
      0,
      0,
      ...be32(text.length + 1),
      ...ascii(text),
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      ...new Array(67).fill(0),
    ]);
  const curve = pad4([...ascii('curv'), 0, 0, 0, 0, ...be32(1), ...be16(563)]);
  const tags: [string, number[]][] = [
    ['desc', desc('sRGB')],
    ['cprt', pad4([...ascii('text'), 0, 0, 0, 0, ...ascii('No copyright, use freely'), 0])],
    ['wtpt', xyz(0.9505, 1, 1.089)],
    ['rXYZ', xyz(0.4361, 0.2225, 0.0139)],
    ['gXYZ', xyz(0.3851, 0.7169, 0.0971)],
    ['bXYZ', xyz(0.1431, 0.0606, 0.7141)],
    ['rTRC', curve],
    ['gTRC', curve],
    ['bTRC', curve],
  ];
  const tableSize = 4 + tags.length * 12;
  let offset = 128 + tableSize;
  const table: number[] = [...be32(tags.length)];
  const data: number[] = [];
  const shared = new Map<number[], number>();
  for (const [sig, body] of tags) {
    let at = shared.get(body);
    if (at === undefined) {
      at = offset;
      shared.set(body, at);
      data.push(...body);
      offset += body.length;
    }
    table.push(...ascii(sig), ...be32(at), ...be32(body.length));
  }
  const size = 128 + tableSize + data.length;
  const header = [
    ...be32(size),
    0,
    0,
    0,
    0,
    0x02,
    0x10,
    0,
    0,
    ...ascii('mntr'),
    ...ascii('RGB '),
    ...ascii('XYZ '),
    ...be16(2024),
    ...be16(1),
    ...be16(1),
    0,
    0,
    0,
    0,
    0,
    0,
    ...ascii('acsp'),
    ...new Array(24).fill(0),
    0,
    0,
    0,
    0,
    ...s15(0.9642),
    ...s15(1),
    ...s15(0.8249),
    ...new Array(48).fill(0),
  ];
  return new Uint8Array([...header, ...table, ...data]);
}

const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The XMP packet, with the same title, author, tool and dates as the information dictionary. */
export function xmpPacket(
  meta: ArchiveMeta,
  when: Date,
  producer: string,
  tool: string,
  level: PdfaLevel = PDFA_CONFORMANCE
): string {
  const iso = when.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const creator = meta.author
    ? `<dc:creator><rdf:Seq><rdf:li>${xmlEscape(meta.author)}</rdf:li></rdf:Seq></dc:creator>`
    : '';
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
<pdfaid:part>${PDFA_PART}</pdfaid:part><pdfaid:conformance>${level}</pdfaid:conformance>
<dc:format>application/pdf</dc:format>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEscape(meta.title)}</rdf:li></rdf:Alt></dc:title>${creator}
<xmp:CreateDate>${iso}</xmp:CreateDate><xmp:ModifyDate>${iso}</xmp:ModifyDate><xmp:MetadataDate>${iso}</xmp:MetadataDate>
<xmp:CreatorTool>${xmlEscape(tool)}</xmp:CreatorTool><pdf:Producer>${xmlEscape(producer)}</pdf:Producer>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`;
}

/** Outline entries nested by heading level: each item's children are the deeper headings after it. */
export interface OutlineNode {
  entry: OutlineEntry;
  children: OutlineNode[];
}

export function outlineTree(entries: readonly OutlineEntry[]): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];
  for (const entry of entries) {
    const node: OutlineNode = { entry, children: [] };
    while (stack.length && stack[stack.length - 1].entry.level >= entry.level) stack.pop();
    (stack.length ? stack[stack.length - 1].children : roots).push(node);
    stack.push(node);
  }
  return roots;
}

async function addOutline(pdf: PdfDocument, entries: readonly OutlineEntry[]): Promise<void> {
  const { PdfName, PdfHexString, PdfNumber, PdfNull } = await import('@contract-core/pdf-library');
  const ctx = pdf.context;
  const pages = pdf.getPages();
  const roots = outlineTree(entries.filter(e => e.title.trim()));
  if (!roots.length || !pages.length) return;
  const rootRef = ctx.nextRef();
  const count = (nodes: OutlineNode[]): number =>
    nodes.reduce((n, x) => n + 1 + count(x.children), 0);
  const write = (nodes: OutlineNode[], parent: PdfRef): PdfRef[] => {
    const refs = nodes.map(() => ctx.nextRef());
    nodes.forEach((node, i) => {
      const page = pages[Math.min(Math.max(node.entry.page, 1), pages.length) - 1];
      const dict = ctx.obj({});
      dict.set(PdfName.of('Title'), PdfHexString.fromText(node.entry.title.trim()));
      dict.set(PdfName.of('Parent'), parent);
      dict.set(
        PdfName.of('Dest'),
        ctx.obj([page.ref, PdfName.of('XYZ'), PdfNull, PdfNumber.of(page.getHeight()), PdfNull])
      );
      if (i > 0) dict.set(PdfName.of('Prev'), refs[i - 1]);
      if (i < refs.length - 1) dict.set(PdfName.of('Next'), refs[i + 1]);
      if (node.children.length) {
        const kids = write(node.children, refs[i]);
        dict.set(PdfName.of('First'), kids[0]);
        dict.set(PdfName.of('Last'), kids[kids.length - 1]);
        dict.set(PdfName.of('Count'), PdfNumber.of(count(node.children)));
      }
      ctx.assign(refs[i], dict);
    });
    return refs;
  };
  const top = write(roots, rootRef);
  ctx.assign(
    rootRef,
    ctx.obj({ Type: 'Outlines', First: top[0], Last: top[top.length - 1], Count: count(roots) })
  );
  pdf.catalog.set(PdfName.of('Outlines'), rootRef);
  pdf.catalog.set(PdfName.of('PageMode'), PdfName.of('UseOutlines'));
}

/** A random 16-byte file identifier as hex, the same in both halves of /ID for a new file. */
function fileId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto?.getRandomValues?.(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Makes an open document archival in place: information and XMP, output intent, /Lang and file
 * identifier. Save it without object streams.
 */
export async function applyArchive(
  pdf: PdfDocument,
  meta: ArchiveMeta,
  level: PdfaLevel = PDFA_CONFORMANCE,
  when = new Date()
): Promise<void> {
  const { PdfName, PdfHexString, PdfString, DEFAULT_PRODUCER } = await import('@contract-core/pdf-library');
  const ctx = pdf.context;
  const stamp = new Date(Math.floor(when.getTime() / 1000) * 1000);
  const producer = DEFAULT_PRODUCER;
  const tool = 'Digital Contracts';
  pdf.setTitle(meta.title, { showInWindowTitleBar: true });
  if (meta.author) pdf.setAuthor(meta.author);
  pdf.setCreator(tool);
  pdf.setProducer(producer);
  pdf.setCreationDate(stamp);
  pdf.setModificationDate(stamp);
  const xmp = ctx.stream(new TextEncoder().encode(xmpPacket(meta, stamp, producer, tool, level)), {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  pdf.catalog.set(PdfName.of('Metadata'), ctx.register(xmp));
  const icc = ctx.stream(srgbIccProfile(), { N: 3 });
  const intent = ctx.obj({
    Type: 'OutputIntent',
    S: 'GTS_PDFA1',
    OutputConditionIdentifier: PdfString.of('sRGB IEC61966-2.1'),
    Info: PdfString.of('sRGB IEC61966-2.1'),
    DestOutputProfile: ctx.register(icc),
  });
  pdf.catalog.set(PdfName.of('OutputIntents'), ctx.obj([ctx.register(intent)]));
  if (meta.lang) pdf.catalog.set(PdfName.of('Lang'), PdfString.of(meta.lang));
  const id = fileId();
  ctx.trailerInfo.ID = ctx.obj([PdfHexString.of(id), PdfHexString.of(id)]);
}

/** Turns a finished export (the image export's bytes) into the archival one. */
export async function toArchivalPdf(
  bytes: Uint8Array,
  meta: ArchiveMeta,
  outline: readonly OutlineEntry[],
  when = new Date(),
  level: PdfaLevel = PDFA_CONFORMANCE
): Promise<Uint8Array> {
  const { PdfDocument } = await import('@contract-core/pdf-library');
  const pdf = await PdfDocument.load(bytes, { updateMetadata: false });
  await applyArchive(pdf, meta, level, when);
  if (outline.length) await addOutline(pdf, outline);
  return pdf.save({ useObjectStreams: false });
}
