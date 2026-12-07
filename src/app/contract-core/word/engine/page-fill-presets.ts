/**
 * The ready fills of Design > Page Color > Fill Effects: multi-colour gradients and Word's
 * two-colour patterns. A pattern is an 8 x 8 tile, `#` for the foreground and `.` for the background.
 */
import { greyPng } from './qr-picture';

export interface GradientPreset {
  id: string;
  /** #RRGGBB stops, evenly spaced from the first to the last. */
  stops: string[];
  angle: number;
}

export interface PatternPreset {
  id: string;
  /** The pattern's name in Word (o:title), which Word shows and which reads it back. */
  title: string;
  rows: string[];
}

export const GRADIENT_PRESETS: readonly GradientPreset[] = [
  { id: 'dawn', stops: ['#FCE4D6', '#F4B183', '#C55A11'], angle: 90 },
  { id: 'dusk', stops: ['#1F3864', '#7030A0', '#F4B183'], angle: 90 },
  { id: 'ocean', stops: ['#DEEBF7', '#5B9BD5', '#1F4E79'], angle: 0 },
  { id: 'calm', stops: ['#E2EFDA', '#A9D08E', '#548235'], angle: 0 },
  { id: 'fog', stops: ['#F2F2F2', '#D9D9D9', '#F2F2F2'], angle: 90 },
  { id: 'parchment', stops: ['#FFF8E7', '#F2E2C4', '#FFF8E7'], angle: 45 },
  { id: 'gold', stops: ['#FFF2CC', '#FFD966', '#BF8F00', '#FFD966'], angle: 90 },
  { id: 'silver', stops: ['#FFFFFF', '#BFBFBF', '#FFFFFF', '#A6A6A6'], angle: 90 },
];

export const PATTERN_PRESETS: readonly PatternPreset[] = [
  { id: 'pct5', title: '5%', rows: ['#.......', '........', '........', '........', '....#...', '........', '........', '........'] },
  { id: 'pct10', title: '10%', rows: ['#.......', '........', '....#...', '........', '#.......', '........', '....#...', '........'] },
  { id: 'pct25', title: '25%', rows: ['#...#...', '........', '..#...#.', '........', '#...#...', '........', '..#...#.', '........'] },
  { id: 'pct50', title: '50%', rows: ['#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#'] },
  { id: 'ltHorz', title: 'Light horizontal', rows: ['########', '........', '........', '........', '########', '........', '........', '........'] },
  { id: 'ltVert', title: 'Light vertical', rows: ['#...#...', '#...#...', '#...#...', '#...#...', '#...#...', '#...#...', '#...#...', '#...#...'] },
  { id: 'ltUpDiag', title: 'Light upward diagonal', rows: ['...#...#', '..#...#.', '.#...#..', '#...#...', '...#...#', '..#...#.', '.#...#..', '#...#...'] },
  { id: 'ltDnDiag', title: 'Light downward diagonal', rows: ['#...#...', '.#...#..', '..#...#.', '...#...#', '#...#...', '.#...#..', '..#...#.', '...#...#'] },
  { id: 'smGrid', title: 'Small grid', rows: ['########', '#...#...', '#...#...', '#...#...', '########', '#...#...', '#...#...', '#...#...'] },
  { id: 'smCheck', title: 'Small checker board', rows: ['##..##..', '##..##..', '..##..##', '..##..##', '##..##..', '##..##..', '..##..##', '..##..##'] },
  { id: 'dotDmnd', title: 'Dotted diamond', rows: ['#.......', '........', '..#...#.', '........', '....#...', '........', '..#...#.', '........'] },
  { id: 'horzBrick', title: 'Horizontal brick', rows: ['########', '#.......', '#.......', '#.......', '########', '....#...', '....#...', '....#...'] },
];

export const patternByTitle = (title: string | null) => PATTERN_PRESETS.find(p => p.title === title) ?? null;
export const patternById = (id: string) => PATTERN_PRESETS.find(p => p.id === id) ?? null;
export const PATTERN_TITLES = new Map(PATTERN_PRESETS.map(p => [p.id, p.title]));

/** The tile as a greyscale PNG, black for the foreground, as Word keeps a pattern's bitmap. */
export function patternPng(p: PatternPreset): Uint8Array {
  const raw = new Uint8Array(9 * 8);
  p.rows.forEach((row, y) => {
    raw[y * 9] = 0;
    for (let x = 0; x < 8; x++) raw[y * 9 + 1 + x] = row[x] === '#' ? 0 : 255;
  });
  return greyPng(raw, 8, 8);
}

/** The tile drawn in two colours, as an SVG data URL for a CSS background. */
export function patternSvgUrl(p: PatternPreset, fore: string, back: string): string {
  const cells = p.rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : ''))).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" shape-rendering="crispEdges"><rect width="8" height="8" fill="${back}"/><g fill="${fore}">${cells}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
