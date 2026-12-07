/** Lookup iteration, glyph skipping and contextual matching shared by GSUB and GPOS. */
import type { BinaryReader } from './binary-reader';
import { GlyphClass } from '../../enums/fonts-glyph-class.enum';
import { LookupFlag } from '../../enums/fonts-lookup-flag.enum';
import { FontLimitError } from './font-errors';
import { FONT_LIMITS } from '../../constants/fonts-3.constants';
import { classOf, coverageIndex, type LayoutTable } from './layout-common';
import type { LayoutEngine } from './layout-engine';
import type { GlyphInfo, Lookup } from '../../types/fonts-layout.types';

export abstract class LookupRun {
  #operations = 0;
  readonly #maxOperations: number;
  protected depth = 0;

  constructor(
    protected readonly engine: LayoutEngine,
    protected readonly table: LayoutTable,
    public buffer: GlyphInfo[]
  ) {
    this.#maxOperations = (buffer.length + 16) * FONT_LIMITS.maxOperationsPerGlyph;
  }

  protected tick(): void {
    if (++this.#operations > this.#maxOperations)
      throw new FontLimitError('shaping took too many lookup operations');
  }

  /** Applies one subtable at a position; returns the next position, or -1 when it did not apply. */
  protected abstract applySubtable(lookup: Lookup, sub: BinaryReader, i: number): number;

  applyLookup(index: number, mask: number): void {
    const lookup = this.table.lookup(index);
    if (!lookup || lookup.type === 0) return;
    if (this.isReverse(lookup)) {
      for (let i = this.buffer.length - 1; i >= 0; i--) {
        if (this.buffer[i].mask & mask && !this.skip(lookup, i)) this.applyAt(lookup, i);
      }
      return;
    }
    for (let i = 0; i < this.buffer.length; ) {
      let next = -1;
      if (this.buffer[i].mask & mask && !this.skip(lookup, i)) next = this.applyAt(lookup, i);
      i = next > i || (next === i && lookup.type === 2) ? next : i + 1;
    }
  }

  protected isReverse(_lookup: Lookup): boolean {
    return false;
  }

  protected applyAt(lookup: Lookup, i: number): number {
    for (const sub of lookup.subtables) {
      this.tick();
      const next = this.applySubtable(lookup, sub, i);
      if (next >= 0) return next;
    }
    return -1;
  }

  /** Applies a lookup at one position (a contextual lookup's nested call). */
  protected applyNested(index: number, i: number): void {
    const lookup = this.table.lookup(index);
    if (!lookup || lookup.type === 0 || i >= this.buffer.length) return;
    if (this.depth >= FONT_LIMITS.maxLookupRecursion)
      throw new FontLimitError('contextual lookups nest too deep');
    if (this.skip(lookup, i)) return;
    this.depth++;
    try {
      this.applyAt(lookup, i);
    } finally {
      this.depth--;
    }
  }

  skip(lookup: Lookup, i: number): boolean {
    const g = this.buffer[i];
    const flag = lookup.flag;
    switch (g.glyphClass) {
      case GlyphClass.Base:
        return (flag & LookupFlag.IgnoreBaseGlyphs) !== 0;
      case GlyphClass.Ligature:
        return (flag & LookupFlag.IgnoreLigatures) !== 0;
      case GlyphClass.Mark: {
        if (flag & LookupFlag.IgnoreMarks) return true;
        const gdef = this.engine.gdef;
        if (flag & LookupFlag.UseMarkFilteringSet)
          return !gdef?.inMarkSet(lookup.markFilteringSet, g.gid);
        const attachType = flag >> 8;
        if (attachType && gdef) return gdef.markAttachClass(g.gid) !== attachType;
        return false;
      }
      default:
        return false;
    }
  }

  next(lookup: Lookup, from: number): number {
    for (let j = from + 1; j < this.buffer.length; j++) if (!this.skip(lookup, j)) return j;
    return -1;
  }

  prev(lookup: Lookup, from: number): number {
    for (let j = from - 1; j >= 0; j--) if (!this.skip(lookup, j)) return j;
    return -1;
  }

  /** Positions of an input sequence starting at `start`, matched by `test(gid, k)` for k = 1..count-1. */
  matchInput(
    lookup: Lookup,
    start: number,
    count: number,
    test: (gid: number, k: number) => boolean
  ): number[] | null {
    const positions = [start];
    let at = start;
    for (let k = 1; k < count; k++) {
      at = this.next(lookup, at);
      if (at < 0 || !test(this.buffer[at].gid, k)) return null;
      positions.push(at);
    }
    return positions;
  }

  matchBacktrack(
    lookup: Lookup,
    start: number,
    count: number,
    test: (gid: number, k: number) => boolean
  ): boolean {
    let at = start;
    for (let k = 0; k < count; k++) {
      at = this.prev(lookup, at);
      if (at < 0 || !test(this.buffer[at].gid, k)) return false;
    }
    return true;
  }

  matchLookahead(
    lookup: Lookup,
    last: number,
    count: number,
    test: (gid: number, k: number) => boolean
  ): boolean {
    let at = last;
    for (let k = 0; k < count; k++) {
      at = this.next(lookup, at);
      if (at < 0 || !test(this.buffer[at].gid, k)) return false;
    }
    return true;
  }

  /** Runs the nested lookups of a matched rule; returns the position after the input sequence. */
  applyRecords(r: BinaryReader, at: number, count: number, positions: number[]): number {
    const pos = positions.slice();
    for (let k = 0; k < count; k++) {
      const seq = r.u16(at + k * 4);
      const index = r.u16(at + k * 4 + 2);
      if (seq >= pos.length) continue;
      const before = this.buffer.length;
      this.applyNested(index, pos[seq]);
      const delta = this.buffer.length - before;
      if (delta)
        for (let m = seq + 1; m < pos.length; m++) pos[m] = Math.max(pos[seq], pos[m] + delta);
    }
    return Math.min(pos[pos.length - 1] + 1, this.buffer.length);
  }

  /** Context (GSUB 5 / GPOS 7) and chained context (GSUB 6 / GPOS 8) subtables. */
  applyContext(sub: BinaryReader, lookup: Lookup, i: number, chained: boolean): number {
    const r = sub;
    const format = r.u16(0);
    const gid = this.buffer[i].gid;
    if (format === 1 || format === 2) {
      const ci = coverageIndex(r, r.u16(2), gid);
      if (ci < 0) return -1;
      let backDef = 0;
      let inputDef = 0;
      let aheadDef = 0;
      let setCountAt: number;
      if (format === 2) {
        if (chained) {
          backDef = r.u16(4);
          inputDef = r.u16(6);
          aheadDef = r.u16(8);
          setCountAt = 10;
        } else {
          inputDef = r.u16(4);
          setCountAt = 6;
        }
      } else {
        setCountAt = 4;
      }
      const setIndex = format === 2 ? classOf(r, inputDef, gid) : ci;
      if (setIndex >= r.u16(setCountAt)) return -1;
      const setOffset = r.u16(setCountAt + 2 + setIndex * 2);
      if (!setOffset) return -1;
      const set = setOffset;
      const ruleCount = r.u16(set);
      const testBack =
        format === 2
          ? (g: number, v: number) => classOf(r, backDef, g) === v
          : (g: number, v: number) => g === v;
      const testInput =
        format === 2
          ? (g: number, v: number) => classOf(r, inputDef, g) === v
          : (g: number, v: number) => g === v;
      const testAhead =
        format === 2
          ? (g: number, v: number) => classOf(r, aheadDef, g) === v
          : (g: number, v: number) => g === v;
      for (let n = 0; n < ruleCount; n++) {
        this.tick();
        let at = set + r.u16(set + 2 + n * 2);
        let backCount = 0;
        let backAt = 0;
        if (chained) {
          backCount = r.u16(at);
          backAt = at + 2;
          at = backAt + backCount * 2;
        }
        const inputCount = r.u16(at);
        if (inputCount === 0) continue;
        let substCount: number;
        let inputAt: number;
        let aheadCount = 0;
        let aheadAt = 0;
        if (chained) {
          inputAt = at + 2;
          at = inputAt + (inputCount - 1) * 2;
          aheadCount = r.u16(at);
          aheadAt = at + 2;
          at = aheadAt + aheadCount * 2;
          substCount = r.u16(at);
          at += 2;
        } else {
          substCount = r.u16(at + 2);
          inputAt = at + 4;
          at = inputAt + (inputCount - 1) * 2;
        }
        const positions = this.matchInput(lookup, i, inputCount, (g, k) =>
          testInput(g, r.u16(inputAt + (k - 1) * 2))
        );
        if (!positions) continue;
        if (
          chained &&
          !this.matchBacktrack(lookup, i, backCount, (g, k) => testBack(g, r.u16(backAt + k * 2)))
        )
          continue;
        if (
          chained &&
          !this.matchLookahead(lookup, positions[positions.length - 1], aheadCount, (g, k) =>
            testAhead(g, r.u16(aheadAt + k * 2))
          )
        )
          continue;
        return this.applyRecords(r, at, substCount, positions);
      }
      return -1;
    }
    if (format === 3) {
      let at = 2;
      if (chained) {
        const backCount = r.u16(at);
        const backAt = at + 2;
        at = backAt + backCount * 2;
        const inputCount = r.u16(at);
        const inputAt = at + 2;
        at = inputAt + inputCount * 2;
        const aheadCount = r.u16(at);
        const aheadAt = at + 2;
        at = aheadAt + aheadCount * 2;
        const substCount = r.u16(at);
        if (inputCount === 0 || coverageIndex(r, r.u16(inputAt), gid) < 0) return -1;
        const positions = this.matchInput(
          lookup,
          i,
          inputCount,
          (g, k) => coverageIndex(r, r.u16(inputAt + k * 2), g) >= 0
        );
        if (!positions) return -1;
        if (
          !this.matchBacktrack(
            lookup,
            i,
            backCount,
            (g, k) => coverageIndex(r, r.u16(backAt + k * 2), g) >= 0
          )
        )
          return -1;
        if (
          !this.matchLookahead(
            lookup,
            positions[positions.length - 1],
            aheadCount,
            (g, k) => coverageIndex(r, r.u16(aheadAt + k * 2), g) >= 0
          )
        )
          return -1;
        return this.applyRecords(r, at + 2, substCount, positions);
      }
      const glyphCount = r.u16(2);
      const substCount = r.u16(4);
      if (glyphCount === 0 || coverageIndex(r, r.u16(6), gid) < 0) return -1;
      const positions = this.matchInput(
        lookup,
        i,
        glyphCount,
        (g, k) => coverageIndex(r, r.u16(6 + k * 2), g) >= 0
      );
      if (!positions) return -1;
      return this.applyRecords(r, 6 + glyphCount * 2, substCount, positions);
    }
    return -1;
  }
}
