/**
 * The compound file ([MS-CFB]) writer: streams (path → bytes) into a version 3 file (512-byte
 * sectors, 64-byte mini sectors), storages joined with '/'. It writes the container of a
 * password-encrypted Office document; `cfb.ts` reads every compound file, this one included.
 */
import { CFB_SIGNATURE } from './signature';

const FREESECT = 0xffffffff;
const ENDOFCHAIN = 0xfffffffe;
const FATSECT = 0xfffffffd;
const DIFSECT = 0xfffffffc;
const NOSTREAM = 0xffffffff;
const MINI_CUTOFF = 4096;
const MINI_SIZE = 64;
const SECTOR = 512;
const DIR_ENTRY = 128;
const HEADER_DIFAT = 109;
const TYPE_STORAGE = 1;
const TYPE_STREAM = 2;
const TYPE_ROOT = 5;

interface Node {
  name: string;
  type: number;
  data: Uint8Array | null;
  children: Node[];
  id: number;
  left: number;
  right: number;
  child: number;
  red: boolean;
  start: number;
}

/** Directory order of [MS-CFB] 2.6.4: shorter names first, then by upper-case code units. */
function compareNames(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  const x = a.toUpperCase();
  const y = b.toUpperCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Siblings as a balanced binary tree. Every level but the last is full, so colouring the last
 * level red and the rest black gives a valid red-black tree.
 */
function buildTree(list: Node[]): number {
  const sorted = [...list].sort((a, b) => compareNames(a.name, b.name));
  let maxDepth = 0;
  const depth = new Map<Node, number>();
  const build = (lo: number, hi: number, d: number): number => {
    if (lo > hi) return NOSTREAM;
    const mid = (lo + hi) >> 1;
    const n = sorted[mid];
    depth.set(n, d);
    maxDepth = Math.max(maxDepth, d);
    n.left = build(lo, mid - 1, d + 1);
    n.right = build(mid + 1, hi, d + 1);
    return n.id;
  };
  const top = build(0, sorted.length - 1, 0);
  const full = sorted.length === 2 ** (maxDepth + 1) - 1;
  for (const n of sorted) n.red = maxDepth > 0 && !full && depth.get(n) === maxDepth;
  return top;
}

/** Writes streams (path → bytes) into a version 3 compound file. */
export function writeCfb(streams: Map<string, Uint8Array>): Uint8Array {
  const root: Node = { name: 'Root Entry', type: TYPE_ROOT, data: null, children: [], id: 0, left: NOSTREAM, right: NOSTREAM, child: NOSTREAM, red: false, start: ENDOFCHAIN };
  const nodes: Node[] = [root];
  const storage = (parent: Node, name: string): Node => {
    let n = parent.children.find((c) => c.name === name);
    if (!n) {
      n = { name, type: TYPE_STORAGE, data: null, children: [], id: nodes.length, left: NOSTREAM, right: NOSTREAM, child: NOSTREAM, red: false, start: 0 };
      nodes.push(n);
      parent.children.push(n);
    }
    return n;
  };
  for (const [path, data] of streams) {
    const parts = path.split('/');
    let parent = root;
    for (const p of parts.slice(0, -1)) parent = storage(parent, p);
    const node: Node = { name: parts[parts.length - 1], type: TYPE_STREAM, data, children: [], id: nodes.length, left: NOSTREAM, right: NOSTREAM, child: NOSTREAM, red: false, start: ENDOFCHAIN };
    nodes.push(node);
    parent.children.push(node);
  }
  for (const n of nodes) if (n.children.length) n.child = buildTree(n.children);

  // Small streams share the mini stream; the rest take whole sectors.
  const small = nodes.filter((n) => n.data && n.data.length < MINI_CUTOFF);
  const large = nodes.filter((n) => n.data && n.data.length >= MINI_CUTOFF);
  const miniFat: number[] = [];
  const miniChunks: Uint8Array[] = [];
  for (const n of small) {
    const count = Math.ceil(n.data!.length / MINI_SIZE);
    if (!count) continue;
    n.start = miniFat.length;
    for (let i = 0; i < count; i++) miniFat.push(i === count - 1 ? ENDOFCHAIN : miniFat.length + 1);
    const padded = new Uint8Array(count * MINI_SIZE);
    padded.set(n.data!);
    miniChunks.push(padded);
  }
  const miniStream = concat(miniChunks);

  const sectors = (bytes: number) => Math.ceil(bytes / SECTOR);
  const fat: number[] = [];
  const blocks: Uint8Array[] = [];
  const allocate = (bytes: Uint8Array): number => {
    const count = sectors(bytes.length);
    if (!count) return ENDOFCHAIN;
    const start = fat.length;
    for (let i = 0; i < count; i++) fat.push(i === count - 1 ? ENDOFCHAIN : fat.length + 1);
    const padded = new Uint8Array(count * SECTOR);
    padded.set(bytes);
    blocks.push(padded);
    return start;
  };
  for (const n of large) n.start = allocate(n.data!);
  root.start = allocate(miniStream);
  const miniFatBytes = u32Array(miniFat, sectors(miniFat.length * 4) * (SECTOR / 4));
  const miniFatStart = allocate(miniFatBytes);
  const dirStart = allocate(directory(nodes, miniStream.length));

  // The FAT describes itself and the DIFAT sectors, so their count is found by iterating.
  let fatCount = 0;
  let difatCount = 0;
  for (;;) {
    const total = fat.length + fatCount + difatCount;
    const needFat = Math.ceil(total / (SECTOR / 4));
    const needDifat = Math.max(0, Math.ceil((needFat - HEADER_DIFAT) / (SECTOR / 4 - 1)));
    if (needFat === fatCount && needDifat === difatCount) break;
    fatCount = needFat;
    difatCount = needDifat;
  }
  const fatStart = fat.length;
  for (let i = 0; i < fatCount; i++) fat.push(FATSECT);
  const difatStart = fat.length;
  for (let i = 0; i < difatCount; i++) fat.push(DIFSECT);
  const fatSectorIds = Array.from({ length: fatCount }, (_, i) => fatStart + i);
  blocks.push(u32Array(fat, fatCount * (SECTOR / 4)));
  const difatEntries: number[] = [];
  const perDifat = SECTOR / 4 - 1;
  for (let i = 0; i < difatCount; i++) {
    const slice = fatSectorIds.slice(HEADER_DIFAT + i * perDifat, HEADER_DIFAT + (i + 1) * perDifat);
    while (slice.length < perDifat) slice.push(FREESECT);
    difatEntries.push(...slice, i === difatCount - 1 ? ENDOFCHAIN : difatStart + i + 1);
  }
  if (difatCount) blocks.push(u32Array(difatEntries, difatEntries.length));

  const header = new Uint8Array(SECTOR);
  const hv = new DataView(header.buffer);
  header.set(CFB_SIGNATURE);
  hv.setUint16(0x18, 0x3e, true);
  hv.setUint16(0x1a, 3, true);
  hv.setUint16(0x1c, 0xfffe, true);
  hv.setUint16(0x1e, 9, true);
  hv.setUint16(0x20, 6, true);
  hv.setUint32(0x2c, fatCount, true);
  hv.setUint32(0x30, dirStart, true);
  hv.setUint32(0x38, MINI_CUTOFF, true);
  hv.setUint32(0x3c, miniFat.length ? miniFatStart : ENDOFCHAIN, true);
  hv.setUint32(0x40, miniFat.length ? sectors(miniFatBytes.length) : 0, true);
  hv.setUint32(0x44, difatCount ? difatStart : ENDOFCHAIN, true);
  hv.setUint32(0x48, difatCount, true);
  for (let i = 0; i < HEADER_DIFAT; i++) hv.setUint32(0x4c + i * 4, fatSectorIds[i] ?? FREESECT, true);
  return concat([header, ...blocks]);
}

function directory(nodes: Node[], miniLength: number): Uint8Array {
  const count = Math.ceil(nodes.length / (SECTOR / DIR_ENTRY)) * (SECTOR / DIR_ENTRY);
  const out = new Uint8Array(count * DIR_ENTRY);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < count; i++) {
    const o = i * DIR_ENTRY;
    const n = nodes[i];
    if (!n) {
      dv.setUint32(o + 0x44, NOSTREAM, true);
      dv.setUint32(o + 0x48, NOSTREAM, true);
      dv.setUint32(o + 0x4c, NOSTREAM, true);
      continue;
    }
    const name = n.name.slice(0, 31);
    for (let c = 0; c < name.length; c++) dv.setUint16(o + c * 2, name.charCodeAt(c), true);
    dv.setUint16(o + 0x40, (name.length + 1) * 2, true);
    out[o + 0x42] = n.type;
    out[o + 0x43] = n.red ? 0 : 1;
    dv.setUint32(o + 0x44, n.left, true);
    dv.setUint32(o + 0x48, n.right, true);
    dv.setUint32(o + 0x4c, n.child, true);
    const size = n.type === TYPE_ROOT ? miniLength : n.data?.length ?? 0;
    dv.setUint32(o + 0x74, n.type === TYPE_STORAGE ? 0 : size ? n.start : ENDOFCHAIN, true);
    dv.setUint32(o + 0x78, size, true);
  }
  return out;
}

function u32Array(values: number[], length: number): Uint8Array {
  const out = new Uint8Array(length * 4);
  const dv = new DataView(out.buffer);
  for (let i = 0; i < length; i++) dv.setUint32(i * 4, values[i] ?? FREESECT, true);
  return out;
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
