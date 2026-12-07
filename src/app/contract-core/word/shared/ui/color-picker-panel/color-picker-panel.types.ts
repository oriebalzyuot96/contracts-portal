import { RgbChannelId } from '../../../core/enums/rgb-channel.enum';
import type { ContrastInk } from '../../../core/utils/color.util';
/** The entry above the swatches that clears the colour, in the wording the control's property uses. */
export enum ColorEmptyOption {
  /** Font colours: the text takes its automatic (style) colour. */
  Automatic = 'automatic',
  /** Fills, highlights and page colours: no colour at all. */
  None = 'none',
}

export type ColorEmptyOptionRef = ColorEmptyOption | `${ColorEmptyOption}`;

/** A swatch in the panel: its colour and the translation key (with parameters) that names it. */
export interface PaletteSwatch {
  hex: string;
  nameKey: string;
  nameParams?: Record<string, string | number>;
  /** For a tint or shade: how it differs from its base colour, such as "Lighter 40%". */
  shadeKey?: string;
  shadePercent?: number;
}

/** One swatch as drawn: its colour, its spoken name, and where it sits in the keyboard grid. */
export interface Cell {
  hex: string;
  name: string;
  row: number;
  col: number;
  ink: ContrastInk;
}

export interface Section {
  id: string;
  key: string;
  titleKey: string;
  rows: Cell[][];
}

/** EyeDropper exists in Chromium browsers only (Chrome, Edge). */
export interface EyeDropperApi {
  open(): Promise<{ sRGBHex: string }>;
}
export type EyeDropperCtor = new () => EyeDropperApi;

export interface RgbChannel {
  id: RgbChannelId;
  label: string;
}

export const RGB_CHANNELS: readonly RgbChannel[] = [
  { id: RgbChannelId.R, label: 'WORD_EDITOR_COLOR_CHANNEL_R' },
  { id: RgbChannelId.G, label: 'WORD_EDITOR_COLOR_CHANNEL_G' },
  { id: RgbChannelId.B, label: 'WORD_EDITOR_COLOR_CHANNEL_B' },
];
