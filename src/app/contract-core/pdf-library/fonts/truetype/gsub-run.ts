/** GSUB lookups: single, multiple, alternate, ligature, context, chained context, reverse chained. */
import type { BinaryReader } from './binary-reader';
import { GlyphClass } from '../../enums/fonts-glyph-class.enum';
import { FontLimitError } from './font-errors';
import { FONT_LIMITS } from '../../constants/fonts-3.constants';
import { coverageIndex, type LayoutTable } from './layout-common';
import type { LayoutEngine } from './layout-engine';
import type { GlyphInfo, Lookup } from '../../types/fonts-layout.types';
import { LookupRun } from './lookup-run';

export class GsubRun extends LookupRun {
  readonly #maxLength: number;

  constructor(engine: LayoutEngine, table: LayoutTable, buffer: GlyphInfo[]) {
    super(engine, table, buffer.slice());
    this.#maxLength = (buffer.length + 16) * FONT_LIMITS.maxGlyphGrowth;
  }

  protected override isReverse(lookup: Lookup): boolean {
    return lookup.type === 8;
  }

  #retype(g: GlyphInfo, gid: number): void {
    g.gid = gid;
    g.glyphClass = this.engine.glyphClassOf(gid, g.glyphClass);
  }

  protected applySubtable(lookup: Lookup, r: BinaryReader, i: number): number {
    const g = this.buffer[i];
    switch (lookup.type) {
      case 1: {
        const format = r.u16(0);
        const ci = coverageIndex(r, r.u16(2), g.gid);
        if (ci < 0) return -1;
        if (format === 1) this.#retype(g, (g.gid + r.i16(4)) & 0xffff);
        else if (format === 2) {
          if (ci >= r.u16(4)) return -1;
          this.#retype(g, r.u16(6 + ci * 2));
        } else return -1;
        return i + 1;
      }
      case 2: {
        const ci = coverageIndex(r, r.u16(2), g.gid);
        if (ci < 0 || ci >= r.u16(4)) return -1;
        const seq = r.u16(6 + ci * 2);
        const count = r.u16(seq);
        if (this.buffer.length + count - 1 > this.#maxLength)
          throw new FontLimitError('multiple substitutions grew the run too much');
        const out: GlyphInfo[] = [];
        for (let k = 0; k < count; k++) {
          const gid = r.u16(seq + 2 + k * 2);
          out.push({
            ...g,
            gid,
            chars: k === 0 ? g.chars : [],
            glyphClass: this.engine.glyphClassOf(gid, g.glyphClass),
          });
        }
        if (count === 0 && i > 0)
          this.buffer[i - 1].chars = [...this.buffer[i - 1].chars, ...g.chars];
        this.buffer.splice(i, 1, ...out);
        return i + count;
      }
      case 3: {
        const ci = coverageIndex(r, r.u16(2), g.gid);
        if (ci < 0 || ci >= r.u16(4)) return -1;
        const set = r.u16(6 + ci * 2);
        if (r.u16(set) === 0) return -1;
        this.#retype(g, r.u16(set + 2));
        return i + 1;
      }
      case 4:
        return this.#ligature(lookup, r, i);
      case 5:
        return this.applyContext(r, lookup, i, false);
      case 6:
        return this.applyContext(r, lookup, i, true);
      case 8:
        return this.#reverseChain(lookup, r, i);
      default:
        return -1;
    }
  }

  #ligature(lookup: Lookup, r: BinaryReader, i: number): number {
    const first = this.buffer[i];
    const ci = coverageIndex(r, r.u16(2), first.gid);
    if (ci < 0 || ci >= r.u16(4)) return -1;
    const set = r.u16(6 + ci * 2);
    const count = r.u16(set);
    for (let n = 0; n < count; n++) {
      this.tick();
      const lig = set + r.u16(set + 2 + n * 2);
      const ligGlyph = r.u16(lig);
      const compCount = r.u16(lig + 2);
      if (compCount === 0) continue;
      const positions = this.matchInput(
        lookup,
        i,
        compCount,
        (gid, k) => gid === r.u16(lig + 4 + (k - 1) * 2)
      );
      if (!positions) continue;
      const chars = positions.flatMap(p => this.buffer[p].chars).sort((a, b) => a - b);
      const between: GlyphInfo[] = [];
      for (let k = 1; k < positions.length; k++) {
        for (let p = positions[k - 1] + 1; p < positions[k]; p++) {
          const mark = this.buffer[p];
          mark.ligComponent = k;
          between.push(mark);
        }
      }
      const last = positions[positions.length - 1];
      const merged: GlyphInfo = {
        ...first,
        gid: ligGlyph,
        chars,
        glyphClass: this.engine.glyphClassOf(ligGlyph, GlyphClass.Ligature),
        ligComponents: compCount,
        ligComponent: 0,
      };
      for (
        let p = last + 1;
        p < this.buffer.length && this.buffer[p].glyphClass === GlyphClass.Mark;
        p++
      )
        this.buffer[p].ligComponent = compCount;
      this.buffer.splice(i, last - i + 1, merged, ...between);
      return i + 1;
    }
    return -1;
  }

  #reverseChain(lookup: Lookup, r: BinaryReader, i: number): number {
    if (r.u16(0) !== 1) return -1;
    const g = this.buffer[i];
    const ci = coverageIndex(r, r.u16(2), g.gid);
    if (ci < 0) return -1;
    const backCount = r.u16(4);
    const backAt = 6;
    const aheadCountAt = backAt + backCount * 2;
    const aheadCount = r.u16(aheadCountAt);
    const aheadAt = aheadCountAt + 2;
    const substCountAt = aheadAt + aheadCount * 2;
    if (ci >= r.u16(substCountAt)) return -1;
    if (
      !this.matchBacktrack(
        lookup,
        i,
        backCount,
        (gid, k) => coverageIndex(r, r.u16(backAt + k * 2), gid) >= 0
      )
    )
      return -1;
    if (
      !this.matchLookahead(
        lookup,
        i,
        aheadCount,
        (gid, k) => coverageIndex(r, r.u16(aheadAt + k * 2), gid) >= 0
      )
    )
      return -1;
    this.#retype(g, r.u16(substCountAt + 2 + ci * 2));
    return i + 1;
  }
}
