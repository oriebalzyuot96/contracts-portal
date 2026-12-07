export const TIFF_TAG_WIDTH = 256;
export const TIFF_TAG_HEIGHT = 257;
export const TIFF_TAG_BITS = 258;
export const TIFF_TAG_COMPRESSION = 259;
export const TIFF_TAG_PHOTOMETRIC = 262;
export const TIFF_TAG_STRIP_OFFSETS = 273;
export const TIFF_TAG_SAMPLES = 277;
export const TIFF_TAG_ROWS_PER_STRIP = 278;
export const TIFF_TAG_STRIP_COUNTS = 279;
export const TIFF_TAG_PLANAR = 284;
export const TIFF_TAG_COLOUR_MAP = 320;

export const TIFF_COMPRESSION_NONE = 1;
export const TIFF_COMPRESSION_PACKBITS = 32773;

export const TIFF_PHOTOMETRIC_WHITE_IS_ZERO = 0;
export const TIFF_PHOTOMETRIC_BLACK_IS_ZERO = 1;
export const TIFF_PHOTOMETRIC_RGB = 2;
export const TIFF_PHOTOMETRIC_PALETTE = 3;

/** Bytes of each field type: byte, ascii, short, long, rational, then the signed and float types. */
export const TIFF_TYPE_SIZE: Readonly<Record<number, number>> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

/** A list read from a header (strips, colour map) is cut at this many values, so a hostile count cannot allocate a lot. */
export const TIFF_MAX_VALUES = 1 << 20;

/** Entries read from the first directory at most. */
export const TIFF_MAX_ENTRIES = 256;
