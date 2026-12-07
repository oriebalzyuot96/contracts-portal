/**
 * Name trees and number trees (ISO 32000-1 7.9.6, 7.9.7): read with cycle, depth and size
 * ceilings, and written back as a balanced tree of leaves under one root.
 */
import type { PdfContext } from '../context';
import { PdfArray, PdfDict, PdfHexString, PdfNumber, PdfString, type PdfObject } from '../objects';
import { INTERACTIVE_LIMITS } from '../constants/interactive-2.constants';
import type { NameTreeEntries, NameTreeKey, TreeReadResult } from '../types/interactive-trees.types';

function readTree<K>(
  context: PdfContext,
  root: PdfObject | undefined,
  leafKey: 'Names' | 'Nums',
  keyOf: (object: PdfObject | undefined) => K | undefined
): TreeReadResult<K> {
  const entries: [K, PdfObject][] = [];
  let truncated = false;
  const seen = new Set<PdfDict>();
  const stack: { node: PdfObject | undefined; depth: number }[] = [{ node: root, depth: 0 }];
  let visited = 0;
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    const dict = context.lookupMaybe(node, PdfDict);
    if (!dict) continue;
    if (
      seen.has(dict) ||
      depth > INTERACTIVE_LIMITS.maxTreeDepth ||
      ++visited > INTERACTIVE_LIMITS.maxTreeNodes
    ) {
      truncated = true;
      continue;
    }
    seen.add(dict);
    const leaf = dict.lookupMaybe(leafKey, PdfArray);
    if (leaf) {
      for (let i = 0; i + 1 < leaf.size(); i += 2) {
        if (entries.length >= INTERACTIVE_LIMITS.maxTreeEntries) {
          truncated = true;
          break;
        }
        const key = keyOf(context.lookup(leaf.get(i)));
        const value = leaf.get(i + 1);
        if (key !== undefined && value !== undefined) entries.push([key, value]);
      }
      if (entries.length >= INTERACTIVE_LIMITS.maxTreeEntries) break;
    }
    const kids = dict.lookupMaybe('Kids', PdfArray);
    if (kids) {
      const limit = Math.min(kids.size(), INTERACTIVE_LIMITS.maxTreeNodes);
      for (let i = limit - 1; i >= 0; i--) stack.push({ node: kids.get(i), depth: depth + 1 });
    }
  }
  return { entries, truncated };
}

/** Name tree entries with keys decoded as text strings. */
export function readNameTree(
  context: PdfContext,
  root: PdfObject | undefined
): TreeReadResult<string> {
  return readTree(context, root, 'Names', key =>
    key instanceof PdfString || key instanceof PdfHexString ? key.decodeText() : undefined
  );
}

/** Name tree entries with both the decoded name and the key object, so rewrites keep key bytes. */
export function readNameTreeEntries(
  context: PdfContext,
  root: PdfObject | undefined
): NameTreeEntries {
  const read = readTree(context, root, 'Names', key =>
    key instanceof PdfString || key instanceof PdfHexString ? key : undefined
  );
  return {
    entries: read.entries.map(([key, value]) => ({ name: key.decodeText(), key, value })),
    truncated: read.truncated,
  };
}

export function readNumberTree(
  context: PdfContext,
  root: PdfObject | undefined
): TreeReadResult<number> {
  const result = readTree(context, root, 'Nums', key =>
    key instanceof PdfNumber && Number.isInteger(key.value) && key.value >= 0
      ? key.value
      : undefined
  );
  return result;
}

const LEAF_SIZE = 64;

/** Byte-order comparison of encoded name tree keys. */
function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/**
 * A name tree of these entries, keys sorted by their encoded bytes. Small trees are one root with
 * /Names; larger ones get leaves of 64 entries with /Limits under intermediate nodes.
 */
export function writeNameTree(
  context: PdfContext,
  entries: readonly [NameTreeKey, PdfObject][]
): PdfDict {
  const keyed = entries
    .map(([key, value]) => ({ key: typeof key === 'string' ? PdfString.of(key) : key, value }))
    .sort((a, b) => compareBytes(a.key.bytes, b.key.bytes));
  const deduped = keyed.filter(
    (item, i) => i === 0 || compareBytes(keyed[i - 1].key.bytes, item.key.bytes) !== 0
  );
  return writeTree(
    context,
    deduped.map(item => [item.key, item.value]),
    'Names'
  );
}

export function writeNumberTree(
  context: PdfContext,
  entries: readonly [number, PdfObject][]
): PdfDict {
  const sorted = [...entries]
    .sort((a, b) => a[0] - b[0])
    .filter((item, i, all) => i === 0 || all[i - 1][0] !== item[0]);
  return writeTree(
    context,
    sorted.map(([key, value]) => [PdfNumber.of(key), value]),
    'Nums'
  );
}

function writeTree(
  context: PdfContext,
  entries: [PdfObject, PdfObject][],
  leafKey: 'Names' | 'Nums'
): PdfDict {
  if (entries.length <= LEAF_SIZE) {
    const root = new PdfDict(context);
    root.set(leafKey, context.obj(entries.flat()));
    return root;
  }
  let level: { node: PdfDict; first: PdfObject; last: PdfObject }[] = [];
  for (let i = 0; i < entries.length; i += LEAF_SIZE) {
    const chunk = entries.slice(i, i + LEAF_SIZE);
    const node = new PdfDict(context);
    node.set(leafKey, context.obj(chunk.flat()));
    node.set('Limits', context.obj([chunk[0][0], chunk[chunk.length - 1][0]]));
    level.push({ node, first: chunk[0][0], last: chunk[chunk.length - 1][0] });
  }
  while (level.length > LEAF_SIZE) {
    const next: typeof level = [];
    for (let i = 0; i < level.length; i += LEAF_SIZE) {
      const chunk = level.slice(i, i + LEAF_SIZE);
      const node = new PdfDict(context);
      node.set('Kids', context.obj(chunk.map(item => context.register(item.node))));
      node.set('Limits', context.obj([chunk[0].first, chunk[chunk.length - 1].last]));
      next.push({ node, first: chunk[0].first, last: chunk[chunk.length - 1].last });
    }
    level = next;
  }
  const root = new PdfDict(context);
  root.set('Kids', context.obj(level.map(item => context.register(item.node))));
  return root;
}
