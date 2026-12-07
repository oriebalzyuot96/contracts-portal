import { TaskSlicer } from '../core/utils/schedule.util';
import { DocxError, DocxErrorReason } from './errors';
import { declaresDtd, parseError, parseXml, serializeXml, W_NS, xmlParser } from './xml';
import { MAX_XML_DEPTH } from './xml-decode';

const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';

/** Main document parts shorter than this are read in one go. */
export const SLICED_XML_CHARS = 1_000_000;

/** Bodies with fewer children than this are written in one go. */
export const SLICED_XML_CHILDREN = 40;

/** Text of the body read per slice: about 15 ms of parsing on a slow laptop. */
const CHUNK_CHARS = 48 * 1024;

/** Written text gathered before it is encoded to UTF-8 in one call. */
const ENCODE_CHARS = 1 << 20;

/** Elements a chunk sits in while parsed on its own: the dc-part holder and the body. */
const CHUNK_WRAPPER_DEPTH = 2;

/** Prefixes the used-prefix scan below can see; any other is looked for by plain search. */
const SIMPLE_PREFIX = /^[\w.-]+$/;

/**
 * Reads a main document part in slices, so a long document does not hold the page for seconds.
 * The body's children are parsed a chunk at a time, each chunk declaring only the namespaces it
 * uses: Chrome parses an element several times slower for every namespace declared around it, and
 * a Word document declares thirty on its root. The chunks are moved into the body of the parsed
 * rest of the part, so the result is the document parseXml returns. Text it cannot split cleanly
 * is parsed in one go.
 */
export async function parseXmlSliced(
  text: string,
  slicer: TaskSlicer,
  minChars = SLICED_XML_CHARS
): Promise<Document> {
  if (text.length < minChars) return parseXml(text);
  if (declaresDtd(text)) throw new DocxError(DocxErrorReason.UnsafeXml);
  const open = /<([\w.-]+:)?body\b[^>]*>/.exec(text);
  if (!open || open[0].endsWith('/>')) return parseXml(text);
  const name = `${open[1] ?? ''}body`;
  const from = open.index + open[0].length;
  const to = text.lastIndexOf(`</${name}>`);
  if (to < from) return parseXml(text);
  const doc = parseXml(text.slice(0, from) + text.slice(to));
  const body = bodyOf(doc);
  if (!body || body.firstChild) return parseXml(text);
  const declared = declarations(doc.documentElement).filter(
    ([prefix]) => !body.hasAttribute(prefix ? `xmlns:${prefix}` : 'xmlns')
  );
  const start = open[0].slice(0, -1);
  const parser = xmlParser();
  for (let at = from; at < to; ) {
    if (slicer.due()) await slicer.next();
    const { cut, deepest } = scanCut(text, at, to, CHUNK_CHARS);
    if (cut < 0) return parseXml(text);
    if (deepest + CHUNK_WRAPPER_DEPTH > MAX_XML_DEPTH)
      throw new DocxError(DocxErrorReason.BadXml, `nested deeper than ${MAX_XML_DEPTH}`);
    const chunk = text.slice(at, cut);
    const used = usedPrefixes(chunk);
    const decls = declared
      .filter(
        ([prefix]) =>
          !prefix ||
          `${prefix}:` === open[1] ||
          (SIMPLE_PREFIX.test(prefix) ? used.has(prefix) : chunk.includes(`${prefix}:`))
      )
      .map(([prefix, uri]) => ` ${prefix ? `xmlns:${prefix}` : 'xmlns'}="${escapeAttr(uri)}"`)
      .join('');
    const wrapped = `<dc-part>${start}${decls}>${chunk}</${name}></dc-part>`;
    const part = parser.parseFromString(wrapped, 'application/xml');
    const err = parseError(part);
    if (err) throw new DocxError(DocxErrorReason.BadXml, (err.textContent ?? '').slice(0, 200));
    const holder = part.documentElement.firstElementChild!;
    while (holder.firstChild) body.appendChild(holder.firstChild);
    at = cut;
  }
  return doc;
}

/**
 * The prefixes a chunk writes in front of an element or attribute name. Every such name follows
 * '<' or white space, so this holds every prefix the chunk needs declared (and may hold more).
 */
function usedPrefixes(chunk: string): Set<string> {
  const out = new Set<string>();
  const re = /[<\s]([\w.-]+):/g;
  for (let m = re.exec(chunk); m; m = re.exec(chunk)) out.add(m[1]);
  return out;
}

/**
 * serializeXml for a part with one very large element, `big` (the document body), whose children
 * are written one at a time, in slices. Written on its own, a child declares the namespaces it
 * uses; the declarations `big` and its ancestors make already are left out again, so the text is
 * the one serializeXml gives, several times faster in Chrome (see parseXmlSliced). A body written
 * in slices comes back already encoded as UTF-8; the rest comes back as text.
 */
export async function serializeXmlSliced(
  doc: Document,
  big: Element,
  slicer: TaskSlicer,
  minChildren = SLICED_XML_CHILDREN
): Promise<string | Uint8Array> {
  if (big.childNodes.length < minChildren) return serializeXml(doc);
  const marker = `dc-children-${Math.random().toString(36).slice(2)}`;
  const shell = big.cloneNode(false) as Element;
  shell.appendChild(doc.createComment(marker));
  // Moving the large element in and out of the tree costs about as much as a slice each.
  if (slicer.due()) await slicer.next();
  big.replaceWith(shell);
  let outer: string;
  try {
    await slicer.next();
    outer = serializeXml(doc);
  } finally {
    shell.replaceWith(big);
  }
  const ends = outer.split(`<!--${marker}-->`);
  if (ends.length !== 2) return serializeXml(doc);
  const scope = new Map<string, string>();
  for (let el: Element | null = big; el; el = el.parentElement) {
    for (const [prefix, uri] of declarations(el)) if (!scope.has(prefix)) scope.set(prefix, uri);
    if (!scope.has(el.prefix ?? '') && el.namespaceURI) scope.set(el.prefix ?? '', el.namespaceURI);
  }
  const out = new Utf8Chunks();
  let pending = ends[0];
  const writer = new XMLSerializer();
  for (let c = big.firstChild; c; c = c.nextSibling) {
    if (slicer.due()) await slicer.next();
    const xml = withoutDeclared(writer.serializeToString(c), scope);
    // DOMs that follow the DOM Parsing spec to the letter make up prefixes (ns1) for attributes
    // whose prefix is declared above the node; only the single pass keeps the document's own.
    if (xml === null) return serializeXml(doc);
    pending += xml;
    if (pending.length >= ENCODE_CHARS) {
      out.add(pending);
      pending = '';
    }
  }
  out.add(pending + ends[1]);
  return out.bytes();
}

/** Text encoded to UTF-8 piece by piece and joined once. */
class Utf8Chunks {
  private static readonly encoder = new TextEncoder();
  private parts: Uint8Array[] = [];
  private size = 0;

  add(text: string) {
    if (!text) return;
    const bytes = Utf8Chunks.encoder.encode(text);
    this.parts.push(bytes);
    this.size += bytes.length;
  }

  bytes(): Uint8Array {
    if (this.parts.length === 1) return this.parts[0];
    const out = new Uint8Array(this.size);
    let at = 0;
    for (const p of this.parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }
}

function bodyOf(doc: Document): Element | null {
  for (let el = doc.documentElement.firstElementChild; el; el = el.nextElementSibling)
    if (el.localName === 'body' && el.namespaceURI === W_NS) return el;
  return null;
}

/** The namespace declarations written on an element, as [prefix, uri]; '' is the default namespace. */
function declarations(el: Element): [string, string][] {
  const out: [string, string][] = [];
  for (const a of Array.from(el.attributes)) {
    if (a.namespaceURI !== XMLNS_NS) continue;
    out.push([a.prefix ? a.localName : '', a.value]);
  }
  return out;
}

/**
 * Leaves out declarations, inside start tags, that repeat one already in scope; null when the
 * serializer made up a prefix (ns1) that the scope does not declare the same way.
 */
function withoutDeclared(xml: string, scope: Map<string, string>): string | null {
  if (!xml.includes(' xmlns')) return xml;
  let madeUp = false;
  const out = xml.replace(
    / xmlns(?::([\w.-]+))?="([^"]*)"/g,
    (m: string, prefix: string | undefined, uri: string, at: number) => {
      if (prefix && /^ns\d+$/.test(prefix) && scope.get(prefix) !== uri) madeUp = true;
      return scope.get(prefix ?? '') === uri && xml.lastIndexOf('<', at) > xml.lastIndexOf('>', at)
        ? ''
        : m;
    }
  );
  return madeUp ? null : out;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/**
 * The end of the first run of whole top-level nodes from `at` that is at least `size` long, or `to`;
 * -1 when the text between does not nest cleanly.
 */
export function nextCut(text: string, at: number, to: number, size: number): number {
  return scanCut(text, at, to, size).cut;
}

/** nextCut, with the deepest element nesting inside the run (top-level elements are depth 1). */
function scanCut(
  text: string,
  at: number,
  to: number,
  size: number
): { cut: number; deepest: number } {
  let depth = 0;
  let deepest = 0;
  let i = at;
  while (i < to) {
    const lt = text.indexOf('<', i);
    if (lt < 0 || lt >= to) break;
    const c = text.charCodeAt(lt + 1);
    let end: number;
    if (c === 33) {
      const close = text.startsWith('<!--', lt)
        ? '-->'
        : text.startsWith('<![CDATA[', lt)
          ? ']]>'
          : null;
      if (!close) return { cut: -1, deepest };
      end = text.indexOf(close, lt + 4);
      if (end < 0) return { cut: -1, deepest };
      end += close.length;
    } else if (c === 63) {
      end = text.indexOf('?>', lt + 2);
      if (end < 0) return { cut: -1, deepest };
      end += 2;
    } else {
      end = tagEnd(text, lt + 1, to);
      if (end < 0) return { cut: -1, deepest };
      if (c === 47) depth--;
      else if (text.charCodeAt(end - 2) !== 47 && ++depth > deepest) deepest = depth;
      if (depth < 0) return { cut: -1, deepest };
    }
    i = end;
    if (depth === 0 && i - at >= size) return { cut: i, deepest };
  }
  return { cut: depth === 0 ? to : -1, deepest };
}

/** Just past the '>' closing the tag that starts before `from`, skipping quoted attribute values. */
function tagEnd(text: string, from: number, to: number): number {
  let quote = 0;
  for (let j = from; j < to; j++) {
    const ch = text.charCodeAt(j);
    if (quote) {
      if (ch === quote) quote = 0;
    } else if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 62) return j + 1;
  }
  return -1;
}
