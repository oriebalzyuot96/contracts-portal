import type { LegacyKind } from '../../../../engine/legacy-form';

/** The kinds of legacy form field, with the key of their names. */
export const LEGACY_KINDS: { kind: LegacyKind; key: string }[] = [
  { kind: 'text', key: 'WORD_EDITOR_LEGACY_FORM_TEXT' },
  { kind: 'check', key: 'WORD_EDITOR_LEGACY_FORM_CHECK' },
  { kind: 'drop', key: 'WORD_EDITOR_LEGACY_FORM_DROP' },
];
