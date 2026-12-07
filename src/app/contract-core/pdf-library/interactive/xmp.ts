/**
 * XMP metadata (ISO 32000-1 14.3.2): reads the catalog's /Metadata packet and writes a packet
 * that matches the document information dictionary, with PDF/A identification on request.
 * The reader is a small tolerant scanner for the properties used here, not a general RDF parser.
 */
import type { PdfDocument } from '../document';
import { decodeStream } from '../filters/decode';
import { PdfRef, PdfStream } from '../objects';
import { INTERACTIVE_LIMITS } from '../constants/interactive-2.constants';
import type {
  MetadataInput,
  PdfaIdentification,
  XmpMetadata,
  XmpPacketInput,
  XmpSyncOptions,
} from '../types/interactive-xmp.types';

const BOM = String.fromCharCode(0xfeff);
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const REPLACEMENT = String.fromCharCode(0xfffd);

function codePoint(value: number): string {
  return Number.isInteger(value) && value >= 0 && value <= 0x10ffff
    ? String.fromCodePoint(value)
    : REPLACEMENT;
}

function unescapeXml(text: string): string {
  return text.replace(
    /&(#x[0-9a-fA-F]{1,8}|#\d{1,10}|amp|lt|gt|quot|apos);/g,
    (_, entity: string) => {
      if (entity.startsWith('#x')) return codePoint(parseInt(entity.slice(2), 16));
      if (entity.startsWith('#')) return codePoint(parseInt(entity.slice(1), 10));
      return ENTITIES[entity];
    }
  );
}

/** Characters XML 1.0 cannot carry (C0 controls other than tab, line feed and carriage return). */
function isXmlChar(code: number): boolean {
  return code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}

function escapeXml(text: string): string {
  let out = '';
  for (const ch of text) {
    if (!isXmlChar(ch.charCodeAt(0))) continue;
    out +=
      ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : ch;
  }
  return out;
}

const NAME_END = new Set([' ', '\t', '\n', '\r', '>', '/']);
const SPACE = new Set([' ', '\t', '\n', '\r']);

/**
 * The content of the first `<qname ...>...</qname>` element ('' for an empty element), found with
 * plain index scans so the cost stays linear in the packet size.
 */
function elementContent(xml: string, qname: string): string | undefined {
  const open = `<${qname}`;
  for (let from = 0; ; ) {
    const start = xml.indexOf(open, from);
    if (start < 0) return undefined;
    from = start + open.length;
    if (!NAME_END.has(xml[from])) continue;
    const tagEnd = xml.indexOf('>', from);
    if (tagEnd < 0) return undefined;
    if (xml[tagEnd - 1] === '/') return '';
    const close = xml.indexOf(`</${qname}`, tagEnd);
    return close < 0 ? undefined : xml.slice(tagEnd + 1, close);
  }
}

/** The texts of the `<rdf:li>` items of a container. */
function listItems(inner: string): string[] {
  const items: string[] = [];
  for (let from = 0; items.length < 10_000; ) {
    const start = inner.indexOf('<rdf:li', from);
    if (start < 0) break;
    const tagEnd = inner.indexOf('>', start);
    if (tagEnd < 0) break;
    if (inner[tagEnd - 1] === '/') {
      items.push('');
      from = tagEnd + 1;
      continue;
    }
    const close = inner.indexOf('</rdf:li', tagEnd);
    if (close < 0) break;
    items.push(unescapeXml(inner.slice(tagEnd + 1, close).trim()));
    from = close + 8;
  }
  return items;
}

/** The value of an attribute `qname="..."` anywhere in the packet. */
function attributeValue(xml: string, qname: string): string | undefined {
  for (let from = 0; ; ) {
    const at = xml.indexOf(qname, from);
    if (at < 0) return undefined;
    from = at + qname.length;
    if (at === 0 || !SPACE.has(xml[at - 1])) continue;
    let i = from;
    while (SPACE.has(xml[i])) i++;
    if (xml[i] !== '=') continue;
    i++;
    while (SPACE.has(xml[i])) i++;
    const quote = xml[i];
    if (quote !== '"' && quote !== "'") continue;
    const end = xml.indexOf(quote, i + 1);
    return end < 0 ? undefined : unescapeXml(xml.slice(i + 1, end));
  }
}

/** The text of a property, as an element (simple or rdf:Alt/Seq/Bag) or as an attribute of rdf:Description. */
function property(xml: string, qname: string): string[] | undefined {
  const inner = elementContent(xml, qname);
  if (inner !== undefined) {
    const items = listItems(inner);
    if (items.length) return items;
    return inner.includes('<rdf:') ? [] : [unescapeXml(inner.trim())];
  }
  const attribute = attributeValue(xml, qname);
  return attribute === undefined ? undefined : [attribute];
}

function parseXmpDate(text: string | undefined): Date | undefined {
  if (!text) return undefined;
  const match =
    /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?)?)?$/.exec(
      text.trim().slice(0, 64)
    );
  if (!match) return undefined;
  const [, y, mo = '01', d = '01', h = '00', mi = '00', s = '00', zone] = match;
  let offset = 0;
  if (zone && zone !== 'Z')
    offset =
      (zone[0] === '-' ? -1 : 1) * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4, 6)));
  return new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) - offset * 60_000);
}

/** Parses an XMP packet. */
export function parseXmp(xml: string): XmpMetadata {
  const first = (qname: string) => property(xml, qname)?.[0];
  const out: XmpMetadata = { raw: xml };
  const set = <K extends keyof XmpMetadata>(key: K, value: XmpMetadata[K] | undefined) => {
    if (value !== undefined && value !== '') out[key] = value;
  };
  set('title', first('dc:title'));
  const authors = property(xml, 'dc:creator');
  if (authors?.length) {
    out.authors = authors;
    out.author = authors.join(', ');
  }
  set('subject', first('dc:description'));
  set('keywords', first('pdf:Keywords') ?? property(xml, 'dc:subject')?.join(', '));
  set('creator', first('xmp:CreatorTool'));
  set('producer', first('pdf:Producer'));
  set('creationDate', parseXmpDate(first('xmp:CreateDate')));
  set('modificationDate', parseXmpDate(first('xmp:ModifyDate')));
  set('metadataDate', parseXmpDate(first('xmp:MetadataDate')));
  const part = Number(first('pdfaid:part'));
  if (Number.isInteger(part) && part > 0) out.pdfaPart = part;
  set('pdfaConformance', first('pdfaid:conformance'));
  return out;
}

/** The catalog's XMP packet, parsed; undefined when there is none or it cannot be read. */
export function readXmp(doc: PdfDocument): XmpMetadata | undefined {
  const stream = doc.catalog.lookupMaybe('Metadata', PdfStream);
  if (!stream) return undefined;
  try {
    const bytes = decodeStream(stream, INTERACTIVE_LIMITS.maxXmpBytes);
    return parseXmp(new TextDecoder('utf-8').decode(bytes));
  } catch {
    return undefined;
  }
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

export function formatXmpDate(date: Date): string {
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}Z`;
}

/** An XMP packet with these values (and room to grow in place, as the format recommends). */
export function buildXmpPacket(values: XmpPacketInput): string {
  const lang = values.language ?? 'x-default';
  const lines: string[] = [];
  const alt = (tag: string, text: string) =>
    lines.push(
      `   <${tag}><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(text)}</rdf:li></rdf:Alt></${tag}>`
    );
  const simple = (tag: string, text: string) =>
    lines.push(`   <${tag}>${escapeXml(text)}</${tag}>`);
  const keywords = Array.isArray(values.keywords)
    ? values.keywords.join(' ')
    : (values.keywords as string | undefined);
  if (values.title !== undefined) alt('dc:title', values.title);
  if (values.author !== undefined)
    lines.push(
      `   <dc:creator><rdf:Seq><rdf:li>${escapeXml(values.author)}</rdf:li></rdf:Seq></dc:creator>`
    );
  if (values.subject !== undefined) alt('dc:description', values.subject);
  if (keywords) {
    const bag = keywords
      .split(/[,;]\s*|\s+/)
      .filter(Boolean)
      .map(k => `<rdf:li>${escapeXml(k)}</rdf:li>`)
      .join('');
    lines.push(`   <dc:subject><rdf:Bag>${bag}</rdf:Bag></dc:subject>`);
    simple('pdf:Keywords', keywords);
  }
  if (values.language)
    lines.push(
      `   <dc:language><rdf:Bag><rdf:li>${escapeXml(lang)}</rdf:li></rdf:Bag></dc:language>`
    );
  lines.push('   <dc:format>application/pdf</dc:format>');
  if (values.producer !== undefined) simple('pdf:Producer', values.producer);
  if (values.creator !== undefined) simple('xmp:CreatorTool', values.creator);
  if (values.creationDate) simple('xmp:CreateDate', formatXmpDate(values.creationDate));
  if (values.modificationDate) simple('xmp:ModifyDate', formatXmpDate(values.modificationDate));
  simple(
    'xmp:MetadataDate',
    formatXmpDate(values.metadataDate ?? values.modificationDate ?? new Date())
  );
  if (values.pdfa) {
    simple('pdfaid:part', String(values.pdfa.part));
    if (values.pdfa.conformance) simple('pdfaid:conformance', values.pdfa.conformance);
  }
  const padding = (' '.repeat(99) + '\n').repeat(20);
  return (
    '<?xpacket begin="' +
    BOM +
    '" id="W5M0MpCehiHzreSzNTczkc9d"?>\n' +
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">\n' +
    ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n' +
    '  <rdf:Description rdf:about=""\n' +
    '    xmlns:dc="http://purl.org/dc/elements/1.1/"\n' +
    '    xmlns:xmp="http://ns.adobe.com/xap/1.0/"\n' +
    '    xmlns:pdf="http://ns.adobe.com/pdf/1.3/"' +
    (values.pdfa ? '\n    xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"' : '') +
    '>\n' +
    lines.join('\n') +
    '\n  </rdf:Description>\n </rdf:RDF>\n</x:xmpmeta>\n' +
    padding +
    '<?xpacket end="w"?>'
  );
}

/**
 * Sets the metadata in both places: the document information dictionary and a fresh XMP packet
 * in the catalog. Values not given are kept from the information dictionary, so the two agree.
 */
export function setMetadata(doc: PdfDocument, input: MetadataInput = {}): string {
  if (input.title !== undefined) doc.setTitle(input.title);
  if (input.author !== undefined) doc.setAuthor(input.author);
  if (input.subject !== undefined) doc.setSubject(input.subject);
  if (input.keywords !== undefined)
    doc.setKeywords(typeof input.keywords === 'string' ? [input.keywords] : input.keywords);
  if (input.creator !== undefined) doc.setCreator(input.creator);
  if (input.producer !== undefined) doc.setProducer(input.producer);
  if (input.creationDate) doc.setCreationDate(input.creationDate);
  if (input.modificationDate) doc.setModificationDate(input.modificationDate);
  if (input.language) doc.setLanguage(input.language);
  return syncXmpFromInfo(doc, { pdfa: input.pdfa, language: input.language });
}

/** Writes an XMP packet from the document information dictionary as it is now; returns the packet. */
export function syncXmpFromInfo(doc: PdfDocument, options: XmpSyncOptions = {}): string {
  const previous = readXmp(doc);
  const pdfa =
    options.pdfa ??
    (previous?.pdfaPart
      ? ({ part: previous.pdfaPart, conformance: previous.pdfaConformance } as PdfaIdentification)
      : undefined);
  const packet = buildXmpPacket({
    title: doc.getTitle(),
    author: doc.getAuthor(),
    subject: doc.getSubject(),
    keywords: doc.getKeywords(),
    creator: doc.getCreator(),
    producer: doc.getProducer(),
    creationDate: doc.getCreationDate(),
    modificationDate: doc.getModificationDate(),
    language: options.language,
    pdfa,
  });
  const stream = doc.context.stream(new TextEncoder().encode(packet), {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  const existing = doc.catalog.get('Metadata');
  if (existing instanceof PdfRef && doc.context.lookup(existing) instanceof PdfStream)
    doc.context.assign(existing, stream);
  else doc.catalog.set('Metadata', doc.context.register(stream));
  return packet;
}
