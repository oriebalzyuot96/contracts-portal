/** GPOS lookups: single, pair, cursive, mark-to-base, mark-to-ligature, mark-to-mark, contexts. */
import type { BinaryReader } from './binary-reader';
import { AttachKind } from '../../enums/fonts-attach-kind.enum';
import { GlyphClass } from '../../enums/fonts-glyph-class.enum';
import { LookupFlag } from '../../enums/fonts-lookup-flag.enum';
import { classOf, coverageIndex, type LayoutTable } from './layout-common';
import type { LayoutEngine } from './layout-engine';
import type { Anchor, GlyphInfo, GlyphPosition, Lookup, ValueRecord } from '../../types/fonts-layout.types';
import { LookupRun } from './lookup-run';

function valueSize(format: number): number {
  let n = 0;
  for (let f = format & 0xff; f; f >>= 1) n += f & 1;
  return n * 2;
}

function readValue(r: BinaryReader, at: number, format: number): ValueRecord {
  const v: ValueRecord = { xPla: 0, yPla: 0, xAdv: 0 };
  let p = at;
  if (format & 0x1) ((v.xPla = r.i16(p)), (p += 2));
  if (format & 0x2) ((v.yPla = r.i16(p)), (p += 2));
  if (format & 0x4) ((v.xAdv = r.i16(p)), (p += 2));
  return v;
}

function readAnchor(r: BinaryReader, at: number): Anchor {
  return { x: r.i16(at + 2), y: r.i16(at + 4) };
}

export class GposRun extends LookupRun {
  constructor(
    engine: LayoutEngine,
    table: LayoutTable,
    buffer: GlyphInfo[],
    private readonly positions: GlyphPosition[],
    private readonly rtl: boolean
  ) {
    super(engine, table, buffer);
  }

  #apply(i: number, v: ValueRecord): void {
    const p = this.positions[i];
    p.xOffset += v.xPla;
    p.yOffset += v.yPla;
    p.xAdvance += v.xAdv;
  }

  protected applySubtable(lookup: Lookup, r: BinaryReader, i: number): number {
    const gid = this.buffer[i].gid;
    switch (lookup.type) {
      case 1: {
        const format = r.u16(0);
        const ci = coverageIndex(r, r.u16(2), gid);
        if (ci < 0) return -1;
        const vf = r.u16(4);
        if (format === 1) this.#apply(i, readValue(r, 6, vf));
        else if (format === 2) {
          if (ci >= r.u16(6)) return -1;
          this.#apply(i, readValue(r, 8 + ci * valueSize(vf), vf));
        } else return -1;
        return i + 1;
      }
      case 2:
        return this.#pair(lookup, r, i);
      case 3:
        return this.#cursive(lookup, r, i);
      case 4:
        return this.#markToBase(lookup, r, i);
      case 5:
        return this.#markToLigature(lookup, r, i);
      case 6:
        return this.#markToMark(lookup, r, i);
      case 7:
        return this.applyContext(r, lookup, i, false);
      case 8:
        return this.applyContext(r, lookup, i, true);
      default:
        return -1;
    }
  }

  #pair(lookup: Lookup, r: BinaryReader, i: number): number {
    const format = r.u16(0);
    const ci = coverageIndex(r, r.u16(2), this.buffer[i].gid);
    if (ci < 0) return -1;
    const j = this.next(lookup, i);
    if (j < 0) return -1;
    const second = this.buffer[j].gid;
    const vf1 = r.u16(4);
    const vf2 = r.u16(6);
    const s1 = valueSize(vf1);
    const s2 = valueSize(vf2);
    if (format === 1) {
      if (ci >= r.u16(8)) return -1;
      const set = r.u16(10 + ci * 2);
      const count = r.u16(set);
      const recordSize = 2 + s1 + s2;
      let lo = 0;
      let hi = count - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const at = set + 2 + mid * recordSize;
        const g = r.u16(at);
        if (g < second) lo = mid + 1;
        else if (g > second) hi = mid - 1;
        else {
          this.#apply(i, readValue(r, at + 2, vf1));
          this.#apply(j, readValue(r, at + 2 + s1, vf2));
          return vf2 ? j + 1 : j;
        }
      }
      return -1;
    }
    if (format === 2) {
      const c1 = classOf(r, r.u16(8), this.buffer[i].gid);
      const c2 = classOf(r, r.u16(10), second);
      const n1 = r.u16(12);
      const n2 = r.u16(14);
      if (c1 >= n1 || c2 >= n2) return -1;
      const at = 16 + (c1 * n2 + c2) * (s1 + s2);
      this.#apply(i, readValue(r, at, vf1));
      this.#apply(j, readValue(r, at + s1, vf2));
      return vf2 ? j + 1 : j;
    }
    return -1;
  }

  #cursive(lookup: Lookup, r: BinaryReader, j: number): number {
    if (r.u16(0) !== 1) return -1;
    const cov = r.u16(2);
    const count = r.u16(4);
    const cj = coverageIndex(r, cov, this.buffer[j].gid);
    if (cj < 0 || cj >= count) return -1;
    const entryOff = r.u16(6 + cj * 4);
    if (!entryOff) return -1;
    const i = this.prev(lookup, j);
    if (i < 0) return -1;
    const ci = coverageIndex(r, cov, this.buffer[i].gid);
    if (ci < 0 || ci >= count) return -1;
    const exitOff = r.u16(6 + ci * 4 + 2);
    if (!exitOff) return -1;
    const entry = readAnchor(r, entryOff);
    const exit = readAnchor(r, exitOff);
    const pi = this.positions[i];
    const pj = this.positions[j];
    if (this.rtl) {
      const d = exit.x + pi.xOffset;
      pi.xAdvance -= d;
      pi.xOffset -= d;
      pj.xAdvance = entry.x + pj.xOffset;
    } else {
      pi.xAdvance = exit.x + pi.xOffset;
      const d = entry.x + pj.xOffset;
      pj.xAdvance -= d;
      pj.xOffset -= d;
    }
    let child = i;
    let parent = j;
    let dy = entry.y - exit.y;
    if (!(lookup.flag & LookupFlag.RightToLeft)) {
      child = j;
      parent = i;
      dy = -dy;
    }
    if (this.positions[parent].attachTo === child) {
      this.positions[parent].attachTo = -1;
      this.positions[parent].attachKind = AttachKind.None;
    }
    const pc = this.positions[child];
    pc.attachTo = parent;
    pc.attachKind = AttachKind.Cursive;
    pc.attachDy = dy;
    return j + 1;
  }

  #attachMark(
    r: BinaryReader,
    markArray: number,
    markIndex: number,
    classCount: number,
    anchorTableBase: number,
    anchorAt: (cls: number) => number,
    base: number,
    i: number
  ): number {
    if (markIndex >= r.u16(markArray)) return -1;
    const cls = r.u16(markArray + 2 + markIndex * 4);
    const markAnchorOff = r.u16(markArray + 2 + markIndex * 4 + 2);
    if (cls >= classCount || !markAnchorOff) return -1;
    const baseAnchorOff = anchorAt(cls);
    if (!baseAnchorOff) return -1;
    const mark = readAnchor(r, markArray + markAnchorOff);
    const anchor = readAnchor(r, anchorTableBase + baseAnchorOff);
    const p = this.positions[i];
    p.attachTo = base;
    p.attachKind = AttachKind.Mark;
    p.attachDx = anchor.x - mark.x;
    p.attachDy = anchor.y - mark.y;
    return i + 1;
  }

  #findBase(i: number, accept: (g: GlyphInfo) => boolean): number {
    for (let j = i - 1; j >= 0; j--) {
      const g = this.buffer[j];
      if (g.glyphClass === GlyphClass.Mark) continue;
      return accept(g) ? j : -1;
    }
    return -1;
  }

  #markToBase(_lookup: Lookup, r: BinaryReader, i: number): number {
    const mi = coverageIndex(r, r.u16(2), this.buffer[i].gid);
    if (mi < 0) return -1;
    const base = this.#findBase(i, () => true);
    if (base < 0) return -1;
    const bi = coverageIndex(r, r.u16(4), this.buffer[base].gid);
    if (bi < 0) return -1;
    const classCount = r.u16(6);
    const markArray = r.u16(8);
    const baseArray = r.u16(10);
    if (bi >= r.u16(baseArray)) return -1;
    const recordAt = baseArray + 2 + bi * classCount * 2;
    return this.#attachMark(
      r,
      markArray,
      mi,
      classCount,
      baseArray,
      cls => r.u16(recordAt + cls * 2),
      base,
      i
    );
  }

  #markToLigature(_lookup: Lookup, r: BinaryReader, i: number): number {
    const mi = coverageIndex(r, r.u16(2), this.buffer[i].gid);
    if (mi < 0) return -1;
    const base = this.#findBase(i, () => true);
    if (base < 0) return -1;
    const li = coverageIndex(r, r.u16(4), this.buffer[base].gid);
    if (li < 0) return -1;
    const classCount = r.u16(6);
    const markArray = r.u16(8);
    const ligArray = r.u16(10);
    if (li >= r.u16(ligArray)) return -1;
    const attach = ligArray + r.u16(ligArray + 2 + li * 2);
    const components = r.u16(attach);
    if (components === 0) return -1;
    const wanted = this.buffer[i].ligComponent;
    const component = (wanted >= 1 && wanted <= components ? wanted : components) - 1;
    const recordAt = attach + 2 + component * classCount * 2;
    return this.#attachMark(
      r,
      markArray,
      mi,
      classCount,
      attach,
      cls => r.u16(recordAt + cls * 2),
      base,
      i
    );
  }

  #markToMark(lookup: Lookup, r: BinaryReader, i: number): number {
    const mi = coverageIndex(r, r.u16(2), this.buffer[i].gid);
    if (mi < 0) return -1;
    const j = this.prev(lookup, i);
    if (j < 0 || this.buffer[j].glyphClass !== GlyphClass.Mark) return -1;
    const bi = coverageIndex(r, r.u16(4), this.buffer[j].gid);
    if (bi < 0) return -1;
    const classCount = r.u16(6);
    const markArray = r.u16(8);
    const mark2Array = r.u16(10);
    if (bi >= r.u16(mark2Array)) return -1;
    const recordAt = mark2Array + 2 + bi * classCount * 2;
    return this.#attachMark(
      r,
      markArray,
      mi,
      classCount,
      mark2Array,
      cls => r.u16(recordAt + cls * 2),
      j,
      i
    );
  }
}
