import { SealPages } from '../enums/page-stamps-seal-pages.enum';
import type { SealSettings } from '../types/page-stamps.types';

export const DEFAULT_SEAL: SealSettings = {
  enabled: false,
  width: 120,
  pages: SealPages.All,
  rtl: false,
  centerY: 0.5,
};
