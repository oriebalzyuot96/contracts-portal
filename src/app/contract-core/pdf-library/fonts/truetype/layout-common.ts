/** OpenType layout common tables: coverage, class definitions, script/feature/lookup lists, GDEF. */
import { BinaryReader } from './binary-reader';
import { FeatureTag } from '../../enums/fonts-feature-tag.enum';
import { GlyphClass } from '../../enums/fonts-glyph-class.enum';
import { LookupFlag } from '../../enums/fonts-lookup-flag.enum';
import { ScriptTag } from '../../enums/fonts-script-tag.enum';
import { FontLimitError, FontParseError } from './font-errors';
import { FONT_LIMITS } from '../../constants/fonts-3.constants';
import type { Lookup } from '../../types/fonts-layout.types';

/** Coverage index of a glyph, or -1. */
export function coverageIndex(r: BinaryReader, offset: number, gid: number): number {
  const format = r.u16(offset);
  const count = r.u16(offset + 2);
  if (format === 1) {
    let lo = 0;
    let hi = count - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const g = r.u16(offset + 4 + mid * 2);
      if (g < gid) lo = mid + 1;
      else if (g > gid) hi = mid - 1;
      else return mid;
    }
    return -1;
  }
  if (format === 2) {
    let lo = 0;
    let hi = count - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const at = offset + 4 + mid * 6;
      const start = r.u16(at);
      const end = r.u16(at + 2);
      if (gid > end) lo = mid + 1;
      else if (gid < start) hi = mid - 1;
      else return r.u16(at + 4) + gid - start;
    }
    return -1;
  }
  throw new FontParseError(`coverage format ${format} unknown`, r.base + offset);
}

/** Class of a glyph in a class definition table (0 when not listed). */
export function classOf(r: BinaryReader, offset: number, gid: number): number {
  if (offset === 0) return 0;
  const format = r.u16(offset);
  if (format === 1) {
    const start = r.u16(offset + 2);
    const count = r.u16(offset + 4);
    if (gid < start || gid >= start + count) return 0;
    return r.u16(offset + 6 + (gid - start) * 2);
  }
  if (format === 2) {
    const count = r.u16(offset + 2);
    let lo = 0;
    let hi = count - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const at = offset + 4 + mid * 6;
      const start = r.u16(at);
      const end = r.u16(at + 2);
      if (gid > end) lo = mid + 1;
      else if (gid < start) hi = mid - 1;
      else return r.u16(at + 4);
    }
    return 0;
  }
  throw new FontParseError(`class definition format ${format} unknown`, r.base + offset);
}

/** Glyph classes and mark sets from GDEF. */
export class Gdef {
  readonly #classDef: number;
  readonly #markAttachDef: number;
  readonly #markSets: number;

  constructor(readonly r: BinaryReader) {
    this.#classDef = r.u16(4);
    this.#markAttachDef = r.u16(10);
    const minor = r.u16(2);
    this.#markSets = minor >= 2 && r.has(12, 2) ? r.u16(12) : 0;
  }

  glyphClass(gid: number): GlyphClass {
    return this.#classDef
      ? (classOf(this.r, this.#classDef, gid) as GlyphClass)
      : GlyphClass.Unknown;
  }

  markAttachClass(gid: number): number {
    return this.#markAttachDef ? classOf(this.r, this.#markAttachDef, gid) : 0;
  }

  inMarkSet(set: number, gid: number): boolean {
    if (!this.#markSets) return false;
    const count = this.r.u16(this.#markSets + 2);
    if (set >= count) return false;
    const offset = this.r.u32(this.#markSets + 4 + set * 4);
    return coverageIndex(this.r, this.#markSets + offset, gid) >= 0;
  }
}

/** GSUB or GPOS: the script, feature and lookup lists. */
export class LayoutTable {
  readonly #scriptList: number;
  readonly #featureList: number;
  readonly #lookupList: number;
  readonly #lookups = new Map<number, Lookup | null>();
  readonly lookupCount: number;

  constructor(
    readonly r: BinaryReader,
    private readonly extensionType: number
  ) {
    const major = r.u16(0);
    if (major !== 1) throw new FontParseError(`layout table version ${major} unsupported`, r.base);
    this.#scriptList = r.u16(4);
    this.#featureList = r.u16(6);
    this.#lookupList = r.u16(8);
    this.lookupCount = this.#lookupList ? r.u16(this.#lookupList) : 0;
    if (this.lookupCount > FONT_LIMITS.maxLayoutRecords)
      throw new FontLimitError('too many lookups');
  }

  hasScript(tag: ScriptTag): boolean {
    return this.#findScript(tag) !== 0;
  }

  #findScript(tag: string): number {
    if (!this.#scriptList) return 0;
    const r = this.r;
    const count = r.u16(this.#scriptList);
    for (let i = 0; i < count; i++) {
      const at = this.#scriptList + 2 + i * 6;
      if (r.tag(at) === tag) return this.#scriptList + r.u16(at + 4);
    }
    return 0;
  }

  /** Feature tags available for a script (with fallbacks DFLT and latn). */
  #langSys(scripts: readonly ScriptTag[]): number {
    for (const tag of [
      ...scripts,
      ScriptTag.Default,
      ScriptTag.DefaultLowercase,
      ScriptTag.Latin,
    ]) {
      const script = this.#findScript(tag);
      if (!script) continue;
      const def = this.r.u16(script);
      if (def) return script + def;
      const langCount = this.r.u16(script + 2);
      if (langCount) return script + this.r.u16(script + 4 + 4);
    }
    return 0;
  }

  /** Lookup indices for each requested feature (in lookup-list order per feature). */
  featureLookups(
    scripts: readonly ScriptTag[],
    features: readonly FeatureTag[]
  ): Map<FeatureTag, number[]> {
    const out = new Map<FeatureTag, number[]>();
    const lang = this.#langSys(scripts);
    if (!lang || !this.#featureList) return out;
    const r = this.r;
    const wanted = new Set<string>(features);
    const featureCount = r.u16(this.#featureList);
    const required = r.u16(lang + 2);
    const indexCount = r.u16(lang + 4);
    const indices: number[] = [];
    if (required !== 0xffff) indices.push(required);
    for (let i = 0; i < indexCount; i++) indices.push(r.u16(lang + 6 + i * 2));
    for (const fi of indices) {
      if (fi >= featureCount) continue;
      const rec = this.#featureList + 2 + fi * 6;
      const tag = r.tag(rec) as FeatureTag;
      if (!wanted.has(tag)) continue;
      const feature = this.#featureList + r.u16(rec + 4);
      const lookupCount = r.u16(feature + 2);
      const list = out.get(tag) ?? [];
      for (let k = 0; k < lookupCount; k++) {
        const li = r.u16(feature + 4 + k * 2);
        if (li < this.lookupCount && !list.includes(li)) list.push(li);
      }
      out.set(tag, list);
    }
    for (const list of out.values()) list.sort((a, b) => a - b);
    return out;
  }

  lookup(index: number): Lookup | null {
    if (this.#lookups.has(index)) return this.#lookups.get(index)!;
    let lookup: Lookup | null = null;
    if (index >= 0 && index < this.lookupCount) {
      const r = this.r;
      const at = this.#lookupList + r.u16(this.#lookupList + 2 + index * 2);
      let type = r.u16(at);
      const flag = r.u16(at + 2);
      const count = r.u16(at + 4);
      const subtables: BinaryReader[] = [];
      const extension = type === this.extensionType;
      for (let i = 0; i < count; i++) {
        let offset = at + r.u16(at + 6 + i * 2);
        if (extension) {
          const realType = r.u16(offset + 2);
          offset += r.u32(offset + 4);
          if (realType === this.extensionType)
            throw new FontParseError('extension lookup points at an extension', r.base + offset);
          if (i === 0) type = realType;
          else if (realType !== type) continue;
        }
        subtables.push(r.sub(offset));
      }
      if (type === this.extensionType) type = 0;
      const markFilteringSet =
        flag & LookupFlag.UseMarkFilteringSet ? r.u16(at + 6 + count * 2) : 0;
      lookup = { index, type, flag, markFilteringSet, subtables };
    }
    this.#lookups.set(index, lookup);
    return lookup;
  }
}
