/**
 * The sfnt container (TrueType and OpenType/CFF fonts): table directory and the tables needed to
 * measure, map, subset and embed a font. Everything reads through {@link BinaryReader}.
 */
import { BinaryReader } from './binary-reader';
import { parseCmap } from './cmap';
import type { CmapTable } from '../../types/fonts-cmap.types';
import { TableTag } from '../../enums/fonts-table-tag.enum';
import { FontLimitError, FontParseError } from './font-errors';
import { FONT_LIMITS } from '../../constants/fonts-3.constants';
import type {
  GlyphBox,
  GlyphComponent,
  HeadTable,
  HheaTable,
  Os2Table,
  PostTable,
  TableRecord,
} from '../../types/fonts-sfnt.types';

const SFNT_TRUETYPE = 0x00010000;
const SFNT_OTTO = 0x4f54544f;
const SFNT_TRUE = 0x74727565;

/** A parsed font. Tables other than the core ones are read on demand by the layout code. */
export class SfntFont {
  readonly reader: BinaryReader;
  readonly tables = new Map<string, TableRecord>();
  readonly head: HeadTable;
  readonly hhea: HheaTable;
  readonly numGlyphs: number;
  readonly os2: Os2Table | undefined;
  readonly post: PostTable | undefined;
  readonly cmap: CmapTable;
  /** True for OpenType fonts with CFF outlines (no glyf table). */
  readonly isCff: boolean;
  readonly postScriptName: string;
  readonly familyName: string;
  readonly #advances: Uint16Array;
  readonly #lsbs: Int16Array;
  readonly #loca: Uint32Array | null;

  constructor(bytes: Uint8Array) {
    if (bytes.length > FONT_LIMITS.maxFontBytes)
      throw new FontLimitError(`file of ${bytes.length} bytes exceeds ${FONT_LIMITS.maxFontBytes}`);
    this.reader = new BinaryReader(bytes);
    const r = this.reader;
    if (r.length < 12) throw new FontParseError('file too short for an sfnt header', 0);
    const version = r.u32(0);
    if (version === 0x774f4646 || version === 0x774f4632)
      throw new FontParseError('WOFF/WOFF2 fonts are not supported; use the TTF or OTF file', 0);
    if (version === 0x74746366)
      throw new FontParseError('font collections (TTC) are not supported', 0);
    if (version !== SFNT_TRUETYPE && version !== SFNT_OTTO && version !== SFNT_TRUE)
      throw new FontParseError('not a TrueType or OpenType font', 0);
    const numTables = r.u16(4);
    if (numTables === 0) throw new FontParseError('empty table directory', 4);
    if (numTables > FONT_LIMITS.maxTables)
      throw new FontLimitError(`${numTables} tables exceed ${FONT_LIMITS.maxTables}`);
    for (let i = 0; i < numTables; i++) {
      const at = 12 + i * 16;
      const record: TableRecord = {
        tag: r.tag(at),
        checksum: r.u32(at + 4),
        offset: r.u32(at + 8),
        length: r.u32(at + 12),
      };
      if (record.offset > r.length || record.length > r.length - record.offset) {
        throw new FontParseError(`table '${record.tag}' lies outside the file`, at);
      }
      if (!this.tables.has(record.tag)) this.tables.set(record.tag, record);
    }

    const head = this.table(TableTag.Head, true);
    if (head.u32(12) !== 0x5f0f3cf5)
      throw new FontParseError('bad head magic number', head.base + 12);
    const unitsPerEm = head.u16(18);
    if (unitsPerEm < 16 || unitsPerEm > 16384)
      throw new FontParseError(`unitsPerEm ${unitsPerEm} out of range`, head.base + 18);
    this.head = {
      unitsPerEm,
      xMin: head.i16(36),
      yMin: head.i16(38),
      xMax: head.i16(40),
      yMax: head.i16(42),
      macStyle: head.u16(44),
      indexToLocFormat: head.i16(50),
    };

    const maxp = this.table(TableTag.Maxp, true);
    this.numGlyphs = maxp.u16(4);
    if (this.numGlyphs === 0) throw new FontParseError('font has no glyphs', maxp.base + 4);

    const hhea = this.table(TableTag.Hhea, true);
    this.hhea = {
      ascender: hhea.i16(4),
      descender: hhea.i16(6),
      lineGap: hhea.i16(8),
      numberOfHMetrics: hhea.u16(34),
    };
    const nh = this.hhea.numberOfHMetrics;
    if (nh === 0 || nh > this.numGlyphs)
      throw new FontParseError(
        `numberOfHMetrics ${nh} invalid for ${this.numGlyphs} glyphs`,
        hhea.base + 34
      );

    const hmtx = this.table(TableTag.Hmtx, true);
    this.#advances = new Uint16Array(this.numGlyphs);
    this.#lsbs = new Int16Array(this.numGlyphs);
    for (let g = 0; g < nh; g++) {
      this.#advances[g] = hmtx.u16(g * 4);
      this.#lsbs[g] = hmtx.i16(g * 4 + 2);
    }
    const lastAdvance = this.#advances[nh - 1];
    for (let g = nh; g < this.numGlyphs; g++) {
      this.#advances[g] = lastAdvance;
      const at = nh * 4 + (g - nh) * 2;
      this.#lsbs[g] = hmtx.has(at, 2) ? hmtx.i16(at) : 0;
    }

    if (this.tables.has(TableTag.Cff2))
      throw new FontParseError(
        'CFF2 (variable OpenType) outlines cannot be embedded in PDF; use a TrueType or CFF version of the font'
      );
    this.isCff = this.tables.has(TableTag.Cff);
    if (this.isCff) {
      validateCff(this.table(TableTag.Cff, true));
      this.#loca = null;
    } else {
      this.#loca = this.#readLoca();
    }

    this.os2 = this.#readOs2();
    this.post = this.#readPost();
    const cmap = this.table(TableTag.Cmap);
    if (!cmap) throw new FontParseError("missing required table 'cmap'");
    this.cmap = parseCmap(cmap);
    const names = this.#readNames();
    this.familyName = names.get(16) ?? names.get(1) ?? 'Font';
    this.postScriptName = sanitizePostScriptName(names.get(6) ?? this.familyName);
  }

  /** A reader over a table, or undefined (an error with `required`). */
  table(tag: string, required: true): BinaryReader;
  table(tag: string, required?: boolean): BinaryReader | undefined;
  table(tag: string, required = false): BinaryReader | undefined {
    const record = this.tables.get(tag);
    if (!record) {
      if (required) throw new FontParseError(`missing required table '${tag}'`);
      return undefined;
    }
    return this.reader.sub(record.offset, record.length);
  }

  tableBytes(tag: string): Uint8Array | undefined {
    const record = this.tables.get(tag);
    return record ? this.reader.slice(record.offset, record.length) : undefined;
  }

  /** Advance width in font units; 0 for an id outside the font. */
  advance(gid: number): number {
    return gid >= 0 && gid < this.numGlyphs ? this.#advances[gid] : 0;
  }

  leftSideBearing(gid: number): number {
    return gid >= 0 && gid < this.numGlyphs ? this.#lsbs[gid] : 0;
  }

  /** Glyph id for a code point (0 when the font has none). */
  glyphForCodePoint(cp: number): number {
    const gid = this.cmap.lookup(cp);
    return gid < this.numGlyphs ? gid : 0;
  }

  #readLoca(): Uint32Array {
    const loca = this.table(TableTag.Loca, true);
    const glyf = this.tables.get(TableTag.Glyf);
    if (!glyf) throw new FontParseError("missing required table 'glyf'");
    const n = this.numGlyphs + 1;
    const offsets = new Uint32Array(n);
    const long = this.head.indexToLocFormat === 1;
    if (!long && this.head.indexToLocFormat !== 0)
      throw new FontParseError(`indexToLocFormat ${this.head.indexToLocFormat} invalid`);
    const available = Math.floor(loca.length / (long ? 4 : 2));
    if (available < n)
      throw new FontParseError(
        `loca has ${available} entries for ${this.numGlyphs} glyphs`,
        loca.base
      );
    for (let i = 0; i < n; i++) {
      const raw = long ? loca.u32(i * 4) : loca.u16(i * 2) * 2;
      offsets[i] = Math.min(raw, glyf.length);
    }
    return offsets;
  }

  /** The raw bytes of a TrueType glyph (empty for an empty glyph or a damaged loca entry). */
  glyphBytes(gid: number): Uint8Array {
    if (!this.#loca || gid < 0 || gid >= this.numGlyphs) return new Uint8Array(0);
    const start = this.#loca[gid];
    const end = this.#loca[gid + 1];
    if (end <= start) return new Uint8Array(0);
    const glyf = this.tables.get(TableTag.Glyf)!;
    return this.reader.slice(glyf.offset + start, end - start);
  }

  /** The glyph's bounding box from its glyf header; undefined for empty or CFF glyphs. */
  glyphBox(gid: number): GlyphBox | undefined {
    const bytes = this.glyphBytes(gid);
    if (bytes.length < 10) return undefined;
    const r = new BinaryReader(bytes);
    return { xMin: r.i16(2), yMin: r.i16(4), xMax: r.i16(6), yMax: r.i16(8) };
  }

  /** Component glyph ids of a composite glyph (empty for simple glyphs). */
  componentsOf(gid: number): number[] {
    return readComponents(this.glyphBytes(gid)).map(c => c.glyph);
  }

  /** The glyph and every glyph its composite parts use, transitively (depth and count capped). */
  closure(gids: Iterable<number>): Set<number> {
    const out = new Set<number>([0]);
    const visit = (gid: number, depth: number) => {
      if (gid < 0 || gid >= this.numGlyphs) return;
      if (depth > FONT_LIMITS.maxCompositeDepth)
        throw new FontLimitError(
          `composite glyphs nest deeper than ${FONT_LIMITS.maxCompositeDepth}`
        );
      const fresh = !out.has(gid);
      out.add(gid);
      if (!fresh && depth > 0) return;
      for (const c of this.componentsOf(gid)) if (!out.has(c)) visit(c, depth + 1);
    };
    for (const gid of gids) visit(gid, 0);
    return out;
  }

  #readOs2(): Os2Table | undefined {
    const os2 = this.table(TableTag.Os2);
    if (!os2 || os2.length < 78) return undefined;
    const version = os2.u16(0);
    const v2 = version >= 2 && os2.length >= 96;
    return {
      version,
      weightClass: os2.u16(4),
      fsType: os2.u16(8),
      familyClass: os2.i16(30),
      fsSelection: os2.u16(62),
      typoAscender: os2.i16(68),
      typoDescender: os2.i16(70),
      typoLineGap: os2.i16(72),
      winAscent: os2.u16(74),
      winDescent: os2.u16(76),
      xHeight: v2 ? os2.i16(86) : undefined,
      capHeight: v2 ? os2.i16(88) : undefined,
    };
  }

  #readPost(): PostTable | undefined {
    const post = this.table(TableTag.Post);
    if (!post || post.length < 32) return undefined;
    return {
      italicAngle: post.fixed(4),
      underlinePosition: post.i16(8),
      underlineThickness: post.i16(10),
      isFixedPitch: post.u32(12) !== 0,
    };
  }

  #readNames(): Map<number, string> {
    const names = new Map<number, string>();
    const name = this.table(TableTag.Name);
    if (!name || name.length < 6) return names;
    try {
      const count = Math.min(name.u16(2), 4096);
      const storage = name.u16(4);
      const score = new Map<number, number>();
      for (let i = 0; i < count; i++) {
        const at = 6 + i * 12;
        if (!name.has(at, 12)) break;
        const platform = name.u16(at);
        const encoding = name.u16(at + 2);
        const language = name.u16(at + 4);
        const id = name.u16(at + 6);
        const length = name.u16(at + 8);
        const offset = storage + name.u16(at + 10);
        if (!name.has(offset, length) || length > 2048) continue;
        const bytes = name.slice(offset, length);
        let text: string | undefined;
        let rank = 0;
        if (platform === 3 || platform === 0) {
          text = '';
          for (let k = 0; k + 1 < bytes.length; k += 2)
            text += String.fromCharCode((bytes[k] << 8) | bytes[k + 1]);
          rank = platform === 3 && language === 0x409 ? 3 : 2;
        } else if (platform === 1 && encoding === 0) {
          text = String.fromCharCode(...bytes);
          rank = 1;
        }
        if (text !== undefined && rank > (score.get(id) ?? 0)) {
          score.set(id, rank);
          names.set(id, text);
        }
      }
    } catch (error) {
      if (!(error instanceof FontParseError)) throw error;
    }
    return names;
  }
}

/** Parses font bytes; throws {@link FontParseError} or {@link FontLimitError} for bad input. */
export function parseFont(bytes: Uint8Array | ArrayBuffer): SfntFont {
  return new SfntFont(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
}

export function sanitizePostScriptName(name: string): string {
  const clean = name.replace(/[^\x21-\x7e]|[[\](){}<>/%#]/g, '').slice(0, 63);
  return clean || 'Font';
}

const ARG_WORDS = 0x0001;
const HAVE_SCALE = 0x0008;
const MORE_COMPONENTS = 0x0020;
const HAVE_XY_SCALE = 0x0040;
const HAVE_2X2 = 0x0080;

/** Components of a composite glyph's bytes. */
export function readComponents(bytes: Uint8Array): GlyphComponent[] {
  if (bytes.length < 10) return [];
  const r = new BinaryReader(bytes);
  if (r.i16(0) >= 0) return [];
  const out: GlyphComponent[] = [];
  let at = 10;
  for (;;) {
    if (out.length >= FONT_LIMITS.maxComponents)
      throw new FontLimitError(
        `composite glyph has more than ${FONT_LIMITS.maxComponents} components`
      );
    const flags = r.u16(at);
    out.push({ indexOffset: at + 2, glyph: r.u16(at + 2) });
    at += 4 + (flags & ARG_WORDS ? 4 : 2);
    if (flags & HAVE_SCALE) at += 2;
    else if (flags & HAVE_XY_SCALE) at += 4;
    else if (flags & HAVE_2X2) at += 8;
    if (!(flags & MORE_COMPONENTS)) break;
    if (at > r.length) throw new FontParseError('composite glyph runs past its end');
  }
  return out;
}

/** Checks the CFF header and its first INDEX so a broken CFF table is refused at load time. */
function validateCff(cff: BinaryReader): void {
  const major = cff.u8(0);
  if (major !== 1 && major !== 2)
    throw new FontParseError(`CFF major version ${major} unsupported`, cff.base);
  const headerSize = cff.u8(2);
  if (major === 1) {
    const count = cff.u16(headerSize);
    if (count === 0) return;
    const offSize = cff.u8(headerSize + 2);
    if (offSize < 1 || offSize > 4)
      throw new FontParseError(`CFF offSize ${offSize} invalid`, cff.base + headerSize + 2);
    const last = headerSize + 3 + count * offSize;
    const readOff = (at: number) => {
      let v = 0;
      for (let i = 0; i < offSize; i++) v = v * 256 + cff.u8(at + i);
      return v;
    };
    const end = last - 1 + readOff(last);
    if (end > cff.length)
      throw new FontParseError('CFF Name INDEX runs past the table', cff.base + headerSize);
  }
}
