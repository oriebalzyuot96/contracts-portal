import { LtvStanding } from '../enums/signature-ltv-ltv-standing.enum';

export const LTV_STANDING_KEYS: Readonly<Record<LtvStanding, string>> = {
  [LtvStanding.Basic]: 'PDF_EDITOR_LTV_STANDING_BASIC',
  [LtvStanding.Timestamped]: 'PDF_EDITOR_LTV_STANDING_TIMESTAMPED',
  [LtvStanding.LongTerm]: 'PDF_EDITOR_LTV_STANDING_LONG_TERM',
  [LtvStanding.Archival]: 'PDF_EDITOR_LTV_STANDING_ARCHIVAL',
};

export const LTV_STANDING_ICONS: Readonly<Record<LtvStanding, string>> = {
  [LtvStanding.Basic]: 'schedule',
  [LtvStanding.Timestamped]: 'more_time',
  [LtvStanding.LongTerm]: 'verified',
  [LtvStanding.Archival]: 'inventory_2',
};
