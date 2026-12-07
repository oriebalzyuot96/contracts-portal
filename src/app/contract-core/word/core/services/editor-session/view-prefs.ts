import { DOC_VIEWS, DocView, clampSplit } from '../../../engine/view-modes';
import { PagePreset } from '../../enums/page-preset.enum';
import { READ_FOCUS, ReadColor, ReadColumn, ReadFocus } from '../../enums/reader-options.enum';
import type { ReaderPrefs, ViewPrefs } from './models/view-prefs.model';
import { DEFAULT_VIEW_PREFS, MULTI_PAGES_MAX, MULTI_PAGES_MIN } from './constants/view-prefs.constants';

const PRESETS: readonly PagePreset[] = [PagePreset.One, PagePreset.Multi, PagePreset.Width, PagePreset.Book];

type Raw = Record<string, unknown>;

function record(value: unknown): Raw {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {};
}

/** Pages across for Multiple Pages, kept inside the range the picker offers. */
export function clampMultiCount(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n)
    ? Math.min(MULTI_PAGES_MAX, Math.max(MULTI_PAGES_MIN, Math.round(n)))
    : DEFAULT_VIEW_PREFS.multiCount;
}

function parseReader(value: unknown): ReaderPrefs {
  const v = record(value);
  const d = DEFAULT_VIEW_PREFS.reader;
  return {
    focus: READ_FOCUS.includes(v['focus'] as ReadFocus) ? (v['focus'] as ReadFocus) : d.focus,
    spacing: v['spacing'] === true,
    column: Object.values(ReadColumn).includes(v['column'] as ReadColumn)
      ? (v['column'] as ReadColumn)
      : d.column,
    color: Object.values(ReadColor).includes(v['color'] as ReadColor)
      ? (v['color'] as ReadColor)
      : d.color,
    syllables: v['syllables'] === true,
  };
}

/** Saved choices, with anything unknown or tampered with replaced by its default. */
export function parseViewPrefs(value: unknown): ViewPrefs {
  const v = record(value);
  return {
    layout: DOC_VIEWS.includes(v['layout'] as DocView)
      ? (v['layout'] as DocView)
      : DEFAULT_VIEW_PREFS.layout,
    pages: PRESETS.includes(v['pages'] as PagePreset) ? (v['pages'] as PagePreset) : null,
    split: typeof v['split'] === 'number' ? clampSplit(v['split']) : null,
    readPaged: v['readPaged'] !== false,
    tight: v['tight'] === true,
    grid: v['grid'] === true,
    rulers: v['rulers'] === true,
    tableResize: v['tableResize'] !== false,
    multiCount: clampMultiCount(v['multiCount']),
    sideToSide: v['sideToSide'] === true,
    reader: parseReader(v['reader']),
  };
}

export function isAnything(_: unknown): _ is unknown {
  return true;
}
