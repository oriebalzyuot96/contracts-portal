import type { StyleKind } from '../../../../engine/style-defs';
import { TranslationKey } from '../../../../core/i18n/translation-key';

/** The style types and the marks Word shows beside each name: ¶ paragraph, a character, ¶a linked. */
export const KIND_LABEL: Record<StyleKind, TranslationKey> = {
  paragraph: 'WORD_EDITOR_STYLE_KIND_PARAGRAPH',
  character: 'WORD_EDITOR_STYLE_KIND_CHARACTER',
  linked: 'WORD_EDITOR_STYLE_KIND_LINKED',
  table: 'WORD_EDITOR_STYLE_KIND_TABLE',
};

export const KIND_GLYPH: Record<StyleKind, string> = { paragraph: '¶', character: 'a', linked: '¶a', table: '⊞' };

/** Names of the direct formatting properties the pane reveals; others show their XML name. */
export const DIRECT_LABELS: Partial<Record<string, TranslationKey>> = {
  b: 'WORD_EDITOR_BOLD', bCs: 'WORD_EDITOR_BOLD', i: 'WORD_EDITOR_ITALIC', iCs: 'WORD_EDITOR_ITALIC', u: 'WORD_EDITOR_UNDERLINE', color: 'WORD_EDITOR_FONT_COLOR', rFonts: 'WORD_EDITOR_FONT', sz: 'WORD_EDITOR_SIZE', szCs: 'WORD_EDITOR_SIZE',
  jc: 'WORD_EDITOR_ALIGNMENT', bidi: 'WORD_EDITOR_DIRECTION', spacing: 'WORD_EDITOR_LINE_SPACING', ind: 'WORD_EDITOR_STYLE_INDENT', keepNext: 'WORD_EDITOR_KEEP_WITH_NEXT', pBdr: 'WORD_EDITOR_STYLE_BORDER',
  shd: 'WORD_EDITOR_STYLE_SHADING', outlineLvl: 'WORD_EDITOR_OUTLINE_LEVEL',
};
