import { StampAnchor } from '../enums/page-stamps-stamp-anchor.enum';
import { StampInk } from '../enums/page-stamps-stamp-ink.enum';
import { DigitSystem } from '../enums/page-stamps-digit-system.enum';
import type { BatesSettings } from '../types/page-numbering.types';

export const BATES_LIMITS = {
  maxStart: 999_999_999,
  maxWidth: 12,
  minFontSize: 6,
  maxFontSize: 48,
  maxMargin: 200,
  maxAffix: 40,
} as const;

export const DEFAULT_BATES: BatesSettings = {
  prefix: '',
  suffix: '',
  start: 1,
  width: 6,
  digits: DigitSystem.Latin,
  anchor: StampAnchor.BottomRight,
  margin: 24,
  fontSize: 10,
  ink: StampInk.Black,
  range: '',
};
