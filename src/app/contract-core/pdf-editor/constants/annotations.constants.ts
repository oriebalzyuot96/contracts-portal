import { StampKind } from '../enums/stamp-kind.enum';

/** Ink colours for stamps: printed on paper, the same in every theme. */
export const STAMP_COLORS: Record<StampKind, string> = {
  approved: '#047857',
  rejected: '#b91c1c',
  received: '#1d4ed8',
  trueCopy: '#4534e4',
  confidential: '#b91c1c',
  paid: '#047857',
  draft: '#6b7280',
  final: '#1f2937',
};

export const STAMP_KINDS = Object.keys(STAMP_COLORS) as StampKind[];

export const PEN_COLORS: readonly string[] = [
  '#1a1a1a',
  '#1d4ed8',
  '#b91c1c',
  '#047857',
  '#4534e4',
];

export const HIGHLIGHT_COLORS: readonly string[] = [
  '#fde047',
  '#86efac',
  '#93c5fd',
  '#f9a8d4',
  '#fdba74',
];

export const NOTE_COLORS: readonly string[] = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8'];
