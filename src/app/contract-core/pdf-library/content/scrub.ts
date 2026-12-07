/**
 * Removing redacted terms from text stored outside the page content. Terms match whole words
 * only (redacting "act" leaves "Contract" alone), case-insensitively. XML is edited token by
 * token: only text nodes, CDATA, comments and attribute values change, entities are decoded
 * before matching and re-escaped after, so the XMP packet stays well formed.
 */
import { PdfHexString, PdfString, type PdfObject, type PdfResolver } from '../objects';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class TermMatcher {
  readonly #pattern: RegExp | null;

  constructor(terms: Iterable<string>) {
    const unique = [...new Set([...terms].map(t => t.trim()).filter(t => t.length > 0))].sort(
      (a, b) => b.length - a.length
    );
    this.#pattern = unique.length
      ? new RegExp(
          `(?<![\\p{L}\\p{N}])(?:${unique.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`,
          'giu'
        )
      : null;
  }

  get empty(): boolean {
    return this.#pattern === null;
  }

  test(text: string): boolean {
    if (!this.#pattern) return false;
    this.#pattern.lastIndex = 0;
    return this.#pattern.test(text);
  }

  /** The text with every term removed and the spaces it leaves collapsed. */
  scrub(text: string): string {
    if (!this.#pattern || !this.test(text)) return text;
    return text
      .replace(this.#pattern, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/^[ \t]+|[ \t]+$/g, '');
  }
}

/** The string object with the terms removed, or null when it holds none of them. */
export function scrubStringObject(
  object: PdfObject | undefined,
  resolver: PdfResolver,
  matcher: TermMatcher
): PdfHexString | null {
  const value = resolver.lookup(object);
  if (!(value instanceof PdfString || value instanceof PdfHexString)) return null;
  const text = value.decodeText();
  const cleaned = matcher.scrub(text);
  return cleaned === text ? null : PdfHexString.fromText(cleaned);
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const cp =
        body[1] === 'x' || body[1] === 'X'
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : whole;
    }
    return ENTITIES[body] ?? whole;
  });
}

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttribute = (text: string, quote: string) =>
  escapeText(text).replace(quote === '"' ? /"/g : /'/g, quote === '"' ? '&quot;' : '&apos;');

function scrubTag(tag: string, matcher: TermMatcher): string {
  return tag.replace(
    /(=\s*)(["'])([^"']*)\2/g,
    (whole, eq: string, quote: string, value: string) => {
      const decoded = decodeEntities(value);
      const cleaned = matcher.scrub(decoded);
      return cleaned === decoded
        ? whole
        : `${eq}${quote}${escapeAttribute(cleaned, quote)}${quote}`;
    }
  );
}

/** XML with the terms removed from its text and attribute values (markup untouched). */
export function scrubXml(xml: string, matcher: TermMatcher): string {
  if (matcher.empty) return xml;
  let out = '';
  let at = 0;
  while (at < xml.length) {
    const open = xml.indexOf('<', at);
    const textEnd = open < 0 ? xml.length : open;
    if (textEnd > at) {
      const raw = xml.slice(at, textEnd);
      const decoded = decodeEntities(raw);
      const cleaned = matcher.scrub(decoded);
      out += cleaned === decoded ? raw : escapeText(cleaned);
    }
    if (open < 0) break;
    let close: number;
    if (xml.startsWith('<!--', open)) {
      close = xml.indexOf('-->', open + 4);
      close = close < 0 ? xml.length : close + 3;
      const body = xml.slice(open + 4, Math.max(open + 4, close - 3));
      out += `<!--${matcher.scrub(body).replace(/--/g, '- -')}-->`;
    } else if (xml.startsWith('<![CDATA[', open)) {
      close = xml.indexOf(']]>', open + 9);
      close = close < 0 ? xml.length : close + 3;
      out += `<![CDATA[${matcher.scrub(xml.slice(open + 9, Math.max(open + 9, close - 3)))}]]>`;
    } else if (xml.startsWith('<?', open)) {
      close = xml.indexOf('?>', open + 2);
      close = close < 0 ? xml.length : close + 2;
      out += xml.slice(open, close);
    } else {
      close = xml.indexOf('>', open + 1);
      close = close < 0 ? xml.length : close + 1;
      out += scrubTag(xml.slice(open, close), matcher);
    }
    at = close;
  }
  return out;
}
