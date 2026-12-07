/** Small ASN.1 readers the signatures DER parser does not offer, built on its nodes. */
import { content, isContext, isUniversal, nodeEnd, parseDer, Tag, toHex } from '../signatures/der';
import type { DerNode } from '../types/signatures-der.types';
import { Asn1Error } from '../signatures/errors';

/** INTEGER content as lowercase hex without redundant leading zero octets. */
export function integerHex(node: DerNode): string {
  if (!isUniversal(node, Tag.Integer) || node.constructed || node.length === 0) {
    throw new Asn1Error('Expected an INTEGER', node.offset);
  }
  let bytes = content(node);
  while (bytes.length > 1 && bytes[0] === 0) bytes = bytes.subarray(1);
  return toHex(bytes);
}

/** A non-negative integer from the content octets of a primitive element (implicitly tagged or not). */
export function contentNumber(node: DerNode): number {
  const bytes = content(node);
  if (node.constructed || bytes.length === 0 || bytes.length > 6 || bytes[0] & 0x80) {
    throw new Asn1Error('Expected a small non-negative integer', node.offset);
  }
  let value = 0;
  for (const b of bytes) value = value * 256 + b;
  return value;
}

/** RFC 3161 Accuracy (seconds, [0] millis, [1] micros) in milliseconds. */
export function accuracyMs(node: DerNode): number {
  let total = 0;
  for (const part of node.children) {
    if (isUniversal(part, Tag.Integer)) total += contentNumber(part) * 1000;
    else if (isContext(part, 0)) total += contentNumber(part);
    else if (isContext(part, 1)) total += contentNumber(part) / 1000;
  }
  return total;
}

/** Whether the bytes are exactly one DER/BER SEQUENCE (what certificates, CRLs and OCSP responses are). */
export function isSingleSequence(bytes: Uint8Array): boolean {
  try {
    const node = parseDer(bytes);
    return isUniversal(node, Tag.Sequence) && nodeEnd(node) === bytes.length;
  } catch (error) {
    if (error instanceof Asn1Error) return false;
    throw error;
  }
}

/** Number of elements in the EXPLICIT [tag] SEQUENCE OF child of `node`, or 0 when absent. */
export function countTaggedSequence(node: DerNode, tag: number): number {
  const wrapper = node.children.find(child => isContext(child, tag));
  const list = wrapper?.children[0];
  return list && isUniversal(list, Tag.Sequence) ? list.children.length : 0;
}
