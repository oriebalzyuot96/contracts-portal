/**
 * Document fonts and the bundled files that stand in for them. The app ships two OFL families as
 * TrueType (assets/fonts/contract-studio): Amiri, a Naskh serif with Latin, and IBM Plex Sans
 * Arabic, a sans with Latin. Every document font maps to one of them by design; the layout's own
 * widths are kept by scaling each run, so lines break and align where the editor put them.
 * Neither family has an italic: italic runs are slanted (a synthetic oblique), as browsers do.
 */
import { FontClass, FontFace } from './pdf-text-export.enum';
import type { FontMapping, FontMetrics } from './pdf-text-export.types';

export const FONT_TABLE: readonly FontMapping[] = [
  {
    fontClass: FontClass.Serif,
    names: [
      'times new roman',
      'times',
      'cambria',
      'georgia',
      'garamond',
      'book antiqua',
      'palatino linotype',
      'constantia',
      'traditional arabic',
      'simplified arabic',
      'arabic typesetting',
      'sakkal majalla',
      'andalus',
      'amiri',
      'noto naskh arabic',
      'scheherazade',
      'scheherazade new',
      'lateef',
      'harmattan',
      'aldhabi',
      'urdu typesetting',
    ],
  },
  {
    fontClass: FontClass.Sans,
    names: [
      'arial',
      'calibri',
      'calibri light',
      'aptos',
      'segoe ui',
      'tahoma',
      'verdana',
      'helvetica',
      'candara',
      'corbel',
      'trebuchet ms',
      'century gothic',
      'gill sans mt',
      'franklin gothic book',
      'microsoft sans serif',
      'arial unicode ms',
      'open sans',
      'roboto',
      'lato',
      'montserrat',
      'cairo',
      'tajawal',
      'almarai',
      'dubai',
      'ibm plex sans arabic',
      'ibm plex sans',
      'noto sans arabic',
      'noto sans',
      'calibri (body)',
    ],
  },
  {
    fontClass: FontClass.Mono,
    names: ['courier new', 'courier', 'consolas', 'lucida console', 'simplified arabic fixed'],
  },
  {
    fontClass: FontClass.Symbol,
    names: ['symbol', 'wingdings', 'wingdings 2', 'wingdings 3', 'webdings', 'marlett', 'mt extra'],
  },
];

const BY_NAME = new Map<string, FontClass>(
  FONT_TABLE.flatMap(row => row.names.map(name => [name, row.fontClass] as [string, FontClass]))
);

/** The family a CSS font stack names first, without quotes. */
export function primaryFamily(css: string): string {
  const first = css.split(',')[0] ?? '';
  return first.replace(/["']/g, '').trim();
}

/** The class of a document font: the table first, then words in its name, else sans. */
export function fontClassOf(family: string): FontClass {
  const name = family.trim().toLowerCase();
  const known = BY_NAME.get(name);
  if (known) return known;
  if (/mono|courier|code/.test(name)) return FontClass.Mono;
  if (/dings|symbol/.test(name)) return FontClass.Symbol;
  if (/serif|roman|naskh|times|book|antiqua|garamond/.test(name) && !/sans/.test(name))
    return FontClass.Serif;
  return FontClass.Sans;
}

/** The document font the watermark, comments and WordArt text are set in: the sans with the Arabic. */
export const OVERLAY_FAMILY = 'IBM Plex Sans Arabic';

/** The faces every export loads: they carry the Arabic and stand in for any font without a metric twin. */
export const BASE_FACES: readonly FontFace[] = [
  FontFace.AmiriRegular,
  FontFace.AmiriBold,
  FontFace.PlexArabicRegular,
  FontFace.PlexArabicBold,
];

/** An Office font with a metric-compatible face: regular, bold, italic and bold italic. */
interface OfficeFamily {
  readonly names: readonly string[];
  readonly fontClass: FontClass;
  readonly faces: readonly [FontFace, FontFace, FontFace, FontFace];
}

const OFFICE_FAMILIES: readonly OfficeFamily[] = [
  {
    names: ['arial', 'helvetica'],
    fontClass: FontClass.Sans,
    faces: [FontFace.ArimoRegular, FontFace.ArimoBold, FontFace.ArimoItalic, FontFace.ArimoBoldItalic],
  },
  {
    names: ['times new roman', 'times'],
    fontClass: FontClass.Serif,
    faces: [FontFace.TinosRegular, FontFace.TinosBold, FontFace.TinosItalic, FontFace.TinosBoldItalic],
  },
  {
    names: ['courier new', 'courier'],
    fontClass: FontClass.Mono,
    faces: [
      FontFace.CousineRegular,
      FontFace.CousineBold,
      FontFace.CousineItalic,
      FontFace.CousineBoldItalic,
    ],
  },
  {
    names: ['calibri', 'calibri light', 'calibri (body)'],
    fontClass: FontClass.Sans,
    faces: [
      FontFace.CarlitoRegular,
      FontFace.CarlitoBold,
      FontFace.CarlitoItalic,
      FontFace.CarlitoBoldItalic,
    ],
  },
  {
    names: ['cambria'],
    fontClass: FontClass.Serif,
    faces: [
      FontFace.CaladeaRegular,
      FontFace.CaladeaBold,
      FontFace.CaladeaItalic,
      FontFace.CaladeaBoldItalic,
    ],
  },
  {
    names: ['georgia', 'constantia', 'palatino linotype'],
    fontClass: FontClass.Serif,
    faces: [FontFace.TinosRegular, FontFace.TinosBold, FontFace.TinosItalic, FontFace.TinosBoldItalic],
  },
  {
    names: ['tahoma', 'verdana', 'trebuchet ms', 'segoe ui', 'aptos', 'dubai', 'cairo'],
    fontClass: FontClass.Sans,
    faces: [FontFace.ArimoRegular, FontFace.ArimoBold, FontFace.ArimoItalic, FontFace.ArimoBoldItalic],
  },
  {
    names: ['consolas', 'lucida console'],
    fontClass: FontClass.Mono,
    faces: [
      FontFace.CousineRegular,
      FontFace.CousineBold,
      FontFace.CousineItalic,
      FontFace.CousineBoldItalic,
    ],
  },
];

const OFFICE_BY_NAME = new Map<string, OfficeFamily>(
  OFFICE_FAMILIES.flatMap(row => row.names.map(name => [name, row] as [string, OfficeFamily]))
);

interface OfficeFaceInfo {
  readonly names: readonly string[];
  readonly fontClass: FontClass;
  readonly bold: boolean;
  readonly italic: boolean;
}

const OFFICE_FACE_INFO = new Map<FontFace, OfficeFaceInfo>(
  OFFICE_FAMILIES.flatMap(row =>
    row.faces.map(
      (face, i): [FontFace, OfficeFaceInfo] => [
        face,
        { names: row.names, fontClass: row.fontClass, bold: i % 2 === 1, italic: i >= 2 },
      ]
    )
  )
);

/** The document font names, weight and slant a metric twin stands in for, or null for a base face. */
export const officeFaceInfo = (face: FontFace): OfficeFaceInfo | null => OFFICE_FACE_INFO.get(face) ?? null;

/** The metric-compatible face for an Office font at a weight and slant, or null for any other font. */
export function officeFace(family: string, bold: boolean, italic: boolean): FontFace | null {
  const row = OFFICE_BY_NAME.get(family.trim().toLowerCase());
  return row ? row.faces[(italic ? 2 : 0) + (bold ? 1 : 0)] : null;
}

/** Whether the face is itself slanted, so no synthetic oblique is added to it. */
export const isSlantedFace = (face: FontFace): boolean => OFFICE_FACE_INFO.get(face)?.italic === true;

/**
 * The bundled face for a document font at a weight: its metric twin when it has one, else Amiri for
 * the serif class and IBM Plex Sans Arabic for the rest (mono and picture fonts included).
 */
export function faceFor(fontClass: FontClass, bold: boolean, family = '', italic = false): FontFace {
  const twin = family ? officeFace(family, bold, italic) : null;
  if (twin) return twin;
  if (fontClass === FontClass.Serif) return bold ? FontFace.AmiriBold : FontFace.AmiriRegular;
  return bold ? FontFace.PlexArabicBold : FontFace.PlexArabicRegular;
}

/** The faces a set of runs needs beyond the base ones, so only those files are read. */
export function extraFacesFor(
  runs: Iterable<{ family: string; bold: boolean; italic: boolean }>
): FontFace[] {
  const found = new Set<FontFace>();
  for (const run of runs) {
    const face = officeFace(primaryFamily(run.family), run.bold, run.italic);
    if (face) found.add(face);
  }
  return [...found];
}

/** Faces to try, in order, when the first has no glyph for some characters. */
export function fallbackFaces(face: FontFace): FontFace[] {
  const order: Partial<Record<FontFace, FontFace[]>> = {
    [FontFace.AmiriRegular]: [FontFace.PlexArabicRegular, FontFace.AmiriBold],
    [FontFace.AmiriBold]: [FontFace.PlexArabicBold, FontFace.AmiriRegular],
    [FontFace.PlexArabicRegular]: [FontFace.AmiriRegular, FontFace.PlexArabicBold],
    [FontFace.PlexArabicBold]: [FontFace.AmiriBold, FontFace.PlexArabicRegular],
  };
  const info = OFFICE_FACE_INFO.get(face);
  if (!info) return [face, ...(order[face] ?? [])];
  const base = faceFor(info.fontClass, info.bold);
  return [face, base, ...(order[base] ?? [])];
}

/**
 * Ascent and descent (OS/2 win metrics, as Chromium on Windows lays text out) of the fonts
 * documents use most. They place each line's baseline where the editor's page puts it; a font
 * not listed lays out with Arial's, the first fallback of every stack the layout writes.
 */
const METRICS: Record<string, FontMetrics> = {
  arial: { ascent: 0.905, descent: 0.212 },
  'times new roman': { ascent: 0.891, descent: 0.216 },
  calibri: { ascent: 0.952, descent: 0.269 },
  cambria: { ascent: 0.95, descent: 0.222 },
  'segoe ui': { ascent: 1.079, descent: 0.251 },
  tahoma: { ascent: 1.0, descent: 0.207 },
  verdana: { ascent: 1.005, descent: 0.21 },
  georgia: { ascent: 0.917, descent: 0.219 },
  'courier new': { ascent: 0.833, descent: 0.3 },
  'traditional arabic': { ascent: 1.007, descent: 0.483 },
  'simplified arabic': { ascent: 1.032, descent: 0.448 },
  'sakkal majalla': { ascent: 1.0, descent: 0.5 },
};

export function metricsOf(family: string): FontMetrics {
  return METRICS[family.trim().toLowerCase()] ?? METRICS['arial'];
}

/** The URL of a bundled face, relative to the app's base. */
export function faceUrl(face: FontFace): string {
  return `assets/fonts/contract-studio/${face}.ttf`;
}
