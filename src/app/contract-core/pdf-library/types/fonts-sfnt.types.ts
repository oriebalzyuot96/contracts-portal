export interface TableRecord {
  readonly tag: string;
  readonly checksum: number;
  readonly offset: number;
  readonly length: number;
}

export interface HeadTable {
  readonly unitsPerEm: number;
  readonly xMin: number;
  readonly yMin: number;
  readonly xMax: number;
  readonly yMax: number;
  readonly macStyle: number;
  readonly indexToLocFormat: number;
}

export interface HheaTable {
  readonly ascender: number;
  readonly descender: number;
  readonly lineGap: number;
  readonly numberOfHMetrics: number;
}

export interface Os2Table {
  readonly version: number;
  readonly weightClass: number;
  readonly fsType: number;
  readonly familyClass: number;
  readonly fsSelection: number;
  readonly typoAscender: number;
  readonly typoDescender: number;
  readonly typoLineGap: number;
  readonly winAscent: number;
  readonly winDescent: number;
  readonly capHeight: number | undefined;
  readonly xHeight: number | undefined;
}

export interface PostTable {
  readonly italicAngle: number;
  readonly underlinePosition: number;
  readonly underlineThickness: number;
  readonly isFixedPitch: boolean;
}

export interface GlyphBox {
  readonly xMin: number;
  readonly yMin: number;
  readonly xMax: number;
  readonly yMax: number;
}

export interface GlyphComponent {
  /** Byte offset of the component's glyph index inside the glyph bytes. */
  readonly indexOffset: number;
  readonly glyph: number;
}
