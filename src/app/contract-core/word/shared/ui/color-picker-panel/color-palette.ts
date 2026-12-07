import { applyShade, normalizeHex, ShadeKind, themeShades } from '../../../core/utils/color.util';
import { PaletteSwatch } from './color-picker-panel.types';

/** Word's theme colour slots in the order of its colour menu: two background/text pairs, then six accents. */
const THEME_SLOTS: { slot: string; nameKey: string; n: number }[] = [
  { slot: 'lt1', nameKey: 'WORD_EDITOR_COLOR_BACKGROUND_N', n: 1 },
  { slot: 'dk1', nameKey: 'WORD_EDITOR_COLOR_TEXT_N', n: 1 },
  { slot: 'lt2', nameKey: 'WORD_EDITOR_COLOR_BACKGROUND_N', n: 2 },
  { slot: 'dk2', nameKey: 'WORD_EDITOR_COLOR_TEXT_N', n: 2 },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ slot: `accent${n}`, nameKey: 'WORD_EDITOR_COLOR_ACCENT_N', n })),
];

/** The Office theme, used when the document carries no theme of its own. */
export const OFFICE_THEME: Readonly<Record<string, string>> = {
  lt1: 'FFFFFF', dk1: '000000', lt2: 'E7E6E6', dk2: '44546A',
  accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5', accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47',
};

/** Word's Standard Colors row. */
export const STANDARD_COLORS: readonly PaletteSwatch[] = [
  { hex: '#c00000', nameKey: 'WORD_EDITOR_COLOR_DARK_RED' },
  { hex: '#ff0000', nameKey: 'WORD_EDITOR_COLOR_RED' },
  { hex: '#ffc000', nameKey: 'WORD_EDITOR_COLOR_ORANGE' },
  { hex: '#ffff00', nameKey: 'WORD_EDITOR_COLOR_YELLOW' },
  { hex: '#92d050', nameKey: 'WORD_EDITOR_COLOR_LIGHT_GREEN' },
  { hex: '#00b050', nameKey: 'WORD_EDITOR_COLOR_GREEN' },
  { hex: '#00b0f0', nameKey: 'WORD_EDITOR_COLOR_LIGHT_BLUE' },
  { hex: '#0070c0', nameKey: 'WORD_EDITOR_COLOR_BLUE' },
  { hex: '#002060', nameKey: 'WORD_EDITOR_COLOR_DARK_BLUE' },
  { hex: '#7030a0', nameKey: 'WORD_EDITOR_COLOR_PURPLE' },
];

export const PALETTE_COLUMNS = 10;

/**
 * Word's theme colour grid: a row of the ten theme colours, then five rows of their tints and
 * shades. `colors` is the document's colour scheme keyed by slot (lt1, dk1, accent1...); missing
 * slots take the Office theme.
 */
export function themeGrid(colors: Readonly<Record<string, string>> | null | undefined): PaletteSwatch[][] {
  const base = THEME_SLOTS.map(({ slot, nameKey, n }) => ({
    hex: normalizeHex(colors?.[slot]) ?? normalizeHex(OFFICE_THEME[slot])!,
    nameKey,
    nameParams: { n },
  }));
  const rows: PaletteSwatch[][] = [base];
  for (let i = 0; i < 5; i++) {
    rows.push(
      base.map((b) => {
        const shade = themeShades(b.hex)[i];
        return {
          ...b,
          hex: applyShade(b.hex, shade),
          shadeKey: shade.kind === ShadeKind.Lighter ? 'WORD_EDITOR_COLOR_LIGHTER' : 'WORD_EDITOR_COLOR_DARKER',
          shadePercent: shade.percent,
        };
      }),
    );
  }
  return rows;
}
