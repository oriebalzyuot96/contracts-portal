import { ListGallery } from '../../core/enums/styles.enum';
import { ListPreset, PresetLevel } from '../../core/models/styles.models';

const LEVELS = 9;
/** "%1.%2.%3." style texts: every level shows the numbers of the levels above it. */
const outline = (sep: string, end: string, style = false): PresetLevel[] =>
  Array.from({ length: LEVELS }, (_, i) => ({
    format: 'decimal',
    text: Array.from({ length: i + 1 }, (_, k) => `%${k + 1}`).join(sep) + end,
    ...(style ? { style: `Heading${i + 1}` } : {}),
  }));
/** Formats that take turns down the levels, each level showing its own number only. */
const cycle = (formats: [string, string][]): PresetLevel[] =>
  Array.from({ length: LEVELS }, (_, i) => ({ format: formats[i % formats.length][0], text: formats[i % formats.length][1].replace('#', `%${i + 1}`) }));

export const BULLET_GLYPHS = ['•', '◦', '▪', '■', '◆', '➢', '✓', '–'];

/** Word-like libraries of the three galleries, with the Arabic formats contracts use. */
export const LIST_PRESETS: readonly ListPreset[] = [
  ...BULLET_GLYPHS.map((text, i) => ({ id: `b${i}`, gallery: ListGallery.Bullet, multi: false, levels: [{ format: 'bullet', text }] })),
  ...([
    ['decimal', '%1.'], ['decimal', '%1)'], ['decimal', '(%1)'], ['hindiNumbers', '%1.'], ['arabicAlpha', '%1.'], ['arabicAbjad', '%1-'],
    ['lowerLetter', '%1)'], ['upperLetter', '%1.'], ['lowerRoman', '%1.'], ['upperRoman', '%1.'], ['decimal', 'البند %1:'],
  ] as const).map(([format, text], i) => ({ id: `n${i}`, gallery: ListGallery.Number, multi: false, levels: [{ format, text }] })),
  { id: 'm0', gallery: ListGallery.Multi, multi: true, levels: outline('.', '.') },
  { id: 'm1', gallery: ListGallery.Multi, multi: true, levels: cycle([['decimal', '#)'], ['lowerLetter', '#)'], ['lowerRoman', '#)']]) },
  { id: 'm2', gallery: ListGallery.Multi, multi: true, levels: cycle([['hindiNumbers', '#.'], ['arabicAlpha', '#)'], ['arabicAbjad', '#-']]) },
  { id: 'm3', gallery: ListGallery.Multi, multi: true, levels: outline('.', '', true) },
];
