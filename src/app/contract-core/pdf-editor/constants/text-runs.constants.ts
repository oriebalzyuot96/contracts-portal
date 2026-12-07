import { RunStyleKey } from '../enums/run-style-key.enum';

export const RUN_STYLE_KEYS: readonly RunStyleKey[] = [
  RunStyleKey.Bold,
  RunStyleKey.Italic,
  RunStyleKey.Underline,
  RunStyleKey.Strike,
  RunStyleKey.Color,
  RunStyleKey.Highlight,
  RunStyleKey.Size,
  RunStyleKey.Font,
  RunStyleKey.Script,
  RunStyleKey.SmallCaps,
  RunStyleKey.LetterSpacing,
];

/** The marker on clipboard spans written by this editor. */
export const RUN_ATTR = 'data-pdf-run';
