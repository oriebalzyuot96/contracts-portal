/**
 * A minimal, bounds-checked ASN.1 reader for DER (and the BER subset signatures use in practice:
 * indefinite lengths on constructed elements, non-minimal length octets). Every length is checked
 * against its parent, nesting and element counts are capped, and every failure is an
 * {@link Asn1Error}, so hostile input can neither throw anything else nor loop.
 */
import type { DerNode, DerOptions } from '../types/signatures-der.types';
import { TagClass } from '../enums/signatures-tag-class.enum';
import { Asn1Error } from './errors';
import { SIGNATURE_LIMITS } from '../constants/signatures.constants';

export const Tag = {
  Boolean: 1,
  Integer: 2,
  BitString: 3,
  OctetString: 4,
  Null: 5,
  Oid: 6,
  Utf8String: 12,
  Sequence: 16,
  Set: 17,
  NumericString: 18,
  PrintableString: 19,
  T61String: 20,
  Ia5String: 22,
  UtcTime: 23,
  GeneralizedTime: 24,
  VisibleString: 26,
  UniversalString: 28,
  BmpString: 30,
} as const;

/** Offset just past the element (including an end-of-contents marker). */
export function nodeEnd(node: DerNode): number {
  return node.offset + node.headerLength + node.length + (node.indefinite ? 2 : 0);
}

/** The content octets. */
export function content(node: DerNode): Uint8Array {
  const start = node.offset + node.headerLength;
  return node.source.subarray(start, start + node.length);
}

/** The whole encoding, identifier to end. */
export function encoding(node: DerNode): Uint8Array {
  return node.source.subarray(node.offset, nodeEnd(node));
}

class Reader {
  nodes = 0;
  constructor(
    readonly source: Uint8Array,
    readonly maxDepth: number,
    readonly maxNodes: number
  ) {}

  read(offset: number, limit: number, depth: number): DerNode {
    const src = this.source;
    if (depth > this.maxDepth) throw new Asn1Error('ASN.1 nesting too deep', offset);
    if (++this.nodes > this.maxNodes) throw new Asn1Error('Too many ASN.1 elements', offset);
    if (offset >= limit) throw new Asn1Error('Truncated ASN.1 element', offset);
    let at = offset;
    const first = src[at++];
    const tagClass = (first >> 6) as TagClass;
    const constructed = (first & 0x20) !== 0;
    let tagNumber = first & 0x1f;
    if (tagNumber === 0x1f) {
      tagNumber = 0;
      for (let i = 0; ; i++) {
        if (at >= limit) throw new Asn1Error('Truncated ASN.1 tag', at);
        if (i >= 4) throw new Asn1Error('ASN.1 tag number too large', at);
        const b = src[at++];
        tagNumber = tagNumber * 128 + (b & 0x7f);
        if (!(b & 0x80)) break;
      }
    }
    if (at >= limit) throw new Asn1Error('Truncated ASN.1 length', at);
    const lengthByte = src[at++];
    let length = 0;
    let indefinite = false;
    if (lengthByte < 0x80) {
      length = lengthByte;
    } else if (lengthByte === 0x80) {
      if (!constructed)
        throw new Asn1Error('Indefinite length on a primitive ASN.1 element', at - 1);
      indefinite = true;
    } else {
      const count = lengthByte & 0x7f;
      if (count > 4 || lengthByte === 0xff) throw new Asn1Error('ASN.1 length too large', at - 1);
      if (at + count > limit) throw new Asn1Error('Truncated ASN.1 length', at);
      for (let i = 0; i < count; i++) length = length * 256 + src[at++];
    }
    const headerLength = at - offset;
    const children: DerNode[] = [];
    if (indefinite) {
      let pos = at;
      for (;;) {
        if (pos + 2 > limit)
          throw new Asn1Error('Unterminated indefinite-length ASN.1 element', pos);
        if (src[pos] === 0 && src[pos + 1] === 0) break;
        const child = this.read(pos, limit, depth + 1);
        children.push(child);
        pos = nodeEnd(child);
      }
      length = pos - at;
    } else {
      if (length > limit - at) throw new Asn1Error('ASN.1 length runs past its container', offset);
      if (constructed) {
        const end = at + length;
        let pos = at;
        while (pos < end) {
          const child = this.read(pos, end, depth + 1);
          children.push(child);
          pos = nodeEnd(child);
        }
      }
    }
    return {
      source: src,
      tagClass,
      constructed,
      tagNumber,
      offset,
      headerLength,
      length,
      indefinite,
      children,
    };
  }
}

/**
 * Parses one element starting at `offset`. Bytes after it are left alone (a signature placeholder
 * is padded with zeros after the CMS structure).
 */
export function parseDer(source: Uint8Array, offset = 0, options: DerOptions = {}): DerNode {
  const reader = new Reader(
    source,
    options.maxDepth ?? SIGNATURE_LIMITS.maxDerDepth,
    options.maxNodes ?? SIGNATURE_LIMITS.maxDerNodes
  );
  return reader.read(offset, source.length, 0);
}

/** Parses the content of a primitive element (an OCTET STRING wrapping DER) as one element. */
export function parseInner(node: DerNode, options: DerOptions = {}): DerNode {
  const start = node.offset + node.headerLength;
  const reader = new Reader(
    node.source.subarray(0, start + node.length),
    options.maxDepth ?? SIGNATURE_LIMITS.maxDerDepth,
    options.maxNodes ?? SIGNATURE_LIMITS.maxDerNodes
  );
  return reader.read(start, start + node.length, 0);
}

// ---- typed access ----------------------------------------------------------------------------

export function isUniversal(node: DerNode | undefined, tag: number): boolean {
  return !!node && node.tagClass === TagClass.Universal && node.tagNumber === tag;
}

export function isContext(node: DerNode | undefined, tag: number): boolean {
  return !!node && node.tagClass === TagClass.Context && node.tagNumber === tag;
}

export function expectUniversal(node: DerNode | undefined, tag: number, what: string): DerNode {
  if (!node || !isUniversal(node, tag)) throw new Asn1Error(`Expected ${what}`, node?.offset ?? 0);
  return node;
}

/** The child at `index`, or an error naming what was expected there. */
export function child(node: DerNode, index: number, what: string): DerNode {
  const found = node.children[index];
  if (!found) throw new Asn1Error(`Missing ${what}`, node.offset);
  return found;
}

/** An OBJECT IDENTIFIER as dotted text. */
export function readOid(node: DerNode): string {
  if (!isUniversal(node, Tag.Oid) || node.constructed)
    throw new Asn1Error('Expected an OBJECT IDENTIFIER', node.offset);
  const bytes = content(node);
  if (bytes.length === 0 || bytes.length > 128)
    throw new Asn1Error('Bad OBJECT IDENTIFIER length', node.offset);
  const arcs: string[] = [];
  let value = 0n;
  let digits = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    value = (value << 7n) | BigInt(b & 0x7f);
    if (++digits > 20) throw new Asn1Error('OBJECT IDENTIFIER arc too large', node.offset + i);
    if (b & 0x80) continue;
    if (arcs.length === 0) {
      const first = value < 40n ? 0n : value < 80n ? 1n : 2n;
      arcs.push(String(first), String(value - first * 40n));
    } else {
      arcs.push(String(value));
    }
    value = 0n;
    digits = 0;
  }
  if (digits) throw new Asn1Error('Truncated OBJECT IDENTIFIER', node.offset);
  return arcs.join('.');
}

/** INTEGER content octets with redundant leading zero octets removed. */
export function readUnsignedIntegerBytes(node: DerNode): Uint8Array {
  if (!isUniversal(node, Tag.Integer) || node.constructed || node.length === 0)
    throw new Asn1Error('Expected an INTEGER', node.offset);
  let bytes = content(node);
  while (bytes.length > 1 && bytes[0] === 0) bytes = bytes.subarray(1);
  return bytes;
}

/** A small INTEGER as a number (throws past 2^48 or for negatives). */
export function readSmallInteger(node: DerNode): number {
  if (!isUniversal(node, Tag.Integer) || node.constructed || node.length === 0)
    throw new Asn1Error('Expected an INTEGER', node.offset);
  const bytes = content(node);
  if (bytes[0] & 0x80)
    throw new Asn1Error('Negative INTEGER where a count was expected', node.offset);
  if (bytes.length > 7) throw new Asn1Error('INTEGER too large', node.offset);
  let value = 0;
  for (const b of bytes) value = value * 256 + b;
  return value;
}

export function readBoolean(node: DerNode): boolean {
  if (!isUniversal(node, Tag.Boolean) || node.length !== 1)
    throw new Asn1Error('Expected a BOOLEAN', node.offset);
  return content(node)[0] !== 0;
}

/** A BIT STRING's bytes (primitive form) and its count of unused bits. */
export function readBitString(node: DerNode): { bytes: Uint8Array; unusedBits: number } {
  if (!isUniversal(node, Tag.BitString) || node.constructed || node.length === 0)
    throw new Asn1Error('Expected a BIT STRING', node.offset);
  const raw = content(node);
  if (raw[0] > 7) throw new Asn1Error('Bad BIT STRING padding', node.offset);
  return { bytes: raw.subarray(1), unusedBits: raw[0] };
}

/** An OCTET STRING's bytes, joining the segments of a constructed (BER) one. */
export function readOctetString(node: DerNode): Uint8Array {
  if (!isUniversal(node, Tag.OctetString))
    throw new Asn1Error('Expected an OCTET STRING', node.offset);
  return octets(node, 0);
}

function octets(node: DerNode, depth: number): Uint8Array {
  if (!node.constructed) return content(node);
  if (depth > 8) throw new Asn1Error('OCTET STRING segments nested too deep', node.offset);
  const parts = node.children.map(c => octets(c, depth + 1));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A character string of any ASN.1 string type, decoded to text. */
export function readString(node: DerNode): string {
  const bytes = node.constructed ? octets(node, 0) : content(node);
  switch (node.tagNumber) {
    case Tag.Utf8String:
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    case Tag.BmpString: {
      let out = '';
      for (let i = 0; i + 1 < bytes.length; i += 2)
        out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      return out;
    }
    case Tag.UniversalString: {
      let out = '';
      for (let i = 0; i + 3 < bytes.length; i += 4) {
        const cp =
          ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
        out += cp <= 0x10ffff ? String.fromCodePoint(cp) : '�';
      }
      return out;
    }
    default: {
      let out = '';
      for (const b of bytes) out += String.fromCharCode(b);
      return out;
    }
  }
}

/** A UTCTime or GeneralizedTime; undefined when it is not one or is not a valid date. */
export function readTime(node: DerNode): Date | undefined {
  if (node.tagClass !== TagClass.Universal || node.constructed) return undefined;
  const text = readString(node);
  if (node.tagNumber === Tag.UtcTime) {
    const m = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{4})$/.exec(text);
    if (!m) return undefined;
    const yy = +m[1];
    return buildDate(
      yy < 50 ? 2000 + yy : 1900 + yy,
      [m[2], m[3], m[4], m[5], m[6]],
      undefined,
      m[7]
    );
  }
  if (node.tagNumber === Tag.GeneralizedTime) {
    const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:[.,](\d{1,9}))?(Z|[+-]\d{4})?$/.exec(
      text
    );
    if (!m) return undefined;
    return buildDate(+m[1], [m[2], m[3], m[4], m[5], m[6]], m[7], m[8]);
  }
  return undefined;
}

function buildDate(
  year: number,
  fields: (string | undefined)[],
  fraction: string | undefined,
  zone: string | undefined
): Date | undefined {
  const [month, day, hour, minute, second] = fields.map(f => (f ? +f : 0));
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 60)
    return undefined;
  const ms = fraction ? Math.round(+`0.${fraction}` * 1000) : 0;
  let utc = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  if (zone && zone !== 'Z') {
    const sign = zone[0] === '-' ? -1 : 1;
    utc -= sign * (+zone.slice(1, 3) * 60 + +zone.slice(3, 5)) * 60_000;
  }
  const date = new Date(utc);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
