import { filterCss } from '../insert-picture.util';
import { Adjust } from '../models/index';
import { FILTER_PRESETS } from './index';
import { FilterPreset } from '../enums/filter-preset.enum';
import { CropHandle } from '../../../../core/enums/crop-handle.enum';
import { TranslationKey } from '../../../../core/i18n/translation-key';

/** The text width of an A4 page with 2.54 cm margins, for a dialog opened without a document. */
export const A4_TEXT_WIDTH_PX = (11906 - 2 * 1440) / 15;

export const MAX_ALT = 500;

export const MIN_ZOOM = 100;

export const MAX_ZOOM = 400;

export const MIN_CM = 0.2;

export const MAX_CM = 55.8;

export const KEY_STEP = 0.01;

export const KEY_STEP_LARGE = 0.05;

export const BYTES_PER_KB = 1024;

export const BYTES_PER_MB = 1024 * 1024;

export const HANDLES: CropHandle[] = [
  CropHandle.Nw,
  CropHandle.N,
  CropHandle.Ne,
  CropHandle.E,
  CropHandle.Se,
  CropHandle.S,
  CropHandle.Sw,
  CropHandle.W,
];

export const ADJUST_RANGE = { min: 0, max: 200 };

/** The filter presets with the CSS filter each previews. */
export const PICTURE_FILTERS: { id: FilterPreset; label: TranslationKey; css: string }[] = (
  [
    [FilterPreset.None, 'WORD_EDITOR_PICTURE_FILTER_NONE'],
    [FilterPreset.Greyscale, 'WORD_EDITOR_PICTURE_FILTER_GREYSCALE'],
    [FilterPreset.Sepia, 'WORD_EDITOR_PICTURE_FILTER_SEPIA'],
    [FilterPreset.Vivid, 'WORD_EDITOR_PICTURE_FILTER_VIVID'],
    [FilterPreset.Soft, 'WORD_EDITOR_PICTURE_FILTER_SOFT'],
    [FilterPreset.Mono, 'WORD_EDITOR_PICTURE_FILTER_MONO'],
  ] as [FilterPreset, TranslationKey][]
).map(([id, label]) => ({ id, label, css: filterCss(FILTER_PRESETS[id]) }));

/** The adjustment sliders of the Adjust step. */
export const ADJUST_SLIDERS: { key: keyof Adjust; label: TranslationKey }[] = [
  { key: 'brightness', label: 'WORD_EDITOR_PICTURE_BRIGHTNESS' },
  { key: 'contrast', label: 'WORD_EDITOR_PICTURE_CONTRAST' },
  { key: 'saturate', label: 'WORD_EDITOR_PICTURE_SATURATION' },
];
