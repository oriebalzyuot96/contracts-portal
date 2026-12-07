import { EditorSessionService } from '../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../core/services/feedback/feedback.service';
import { TranslationParams } from '../../core/services/i18n/types/i18n.types';
import { StylesService } from '../../core/services/styles/styles.service';
import { selectSimilar, SimilarKind } from '../../engine/similar';
import { DropdownOption } from '../../shared/ui/dropdown/dropdown.types';

type Translate = (key: string, params?: TranslationParams) => string;

/** The Select menu item that redefines the caret paragraph's style from the selection. */
export const UPDATE_STYLE = 'update-style';

/** Word's Home > Editing > Select menu: everything of one kind at once, so one change reaches it all. */
export function selectSimilarOptions(t: Translate, testPrefix: string): DropdownOption[] {
  const option = (value: SimilarKind, key: string, icon: DropdownOption['icon']): DropdownOption<SimilarKind> => ({
    value,
    label: t(key),
    icon,
    testId: `${testPrefix}select-${value}`,
  });
  return [
    option('alike', 'WORD_EDITOR_SELECT_ALIKE', 'brush'),
    option('headings', 'WORD_EDITOR_SELECT_HEADINGS', 'outline'),
    option('bullets', 'WORD_EDITOR_SELECT_BULLETS', 'listBullet'),
    option('numbers', 'WORD_EDITOR_SELECT_NUMBERS', 'listNumber'),
    option('tables', 'WORD_EDITOR_SELECT_TABLES', 'table'),
  ];
}

/**
 * The style "Update <name> to match selection" would redefine: the caret paragraph's, when the
 * document defines it. Reads the session's caret format and style list, so a computed follows it.
 */
export function styleToUpdate(session: EditorSessionService): { id: string; name: string } | null {
  const id = session.fmt().style;
  const name = session.styleOptions().find(o => o.value === id)?.label ?? id;
  return id && session.doc?.styles.styles.has(id) ? { id, name } : null;
}

/** The Select menu with "Update <style> to match selection" after the kinds, when there is a style to update. */
export function selectMenuOptions(session: EditorSessionService, t: Translate, testPrefix: string): DropdownOption[] {
  const style = styleToUpdate(session);
  const update: DropdownOption[] = style
    ? [{ value: UPDATE_STYLE, label: t('WORD_EDITOR_SELECT_UPDATE_STYLE', { name: style.name }), icon: 'reopen', testId: `${testPrefix}select-${UPDATE_STYLE}` }]
    : [];
  return [...selectSimilarOptions(t, testPrefix), ...update];
}

/**
 * Runs a Select menu pick: selects every part of the kind and gives the editor its focus back, saying
 * so when there is none, or updates the caret paragraph's style to match the selection.
 */
export function runSelectSimilar(
  session: EditorSessionService,
  feedback: FeedbackService,
  styles: StylesService,
  kind: string,
): number {
  if (kind === UPDATE_STYLE) {
    const style = styleToUpdate(session);
    if (style) void styles.updateToMatch(style.id);
    return 0;
  }
  const editor = session.view?.editor;
  if (!kind || !editor) return 0;
  const count = selectSimilar(editor, kind as SimilarKind);
  if (!count) feedback.info('WORD_EDITOR_SELECT_NONE');
  session.syncFormat();
  session.focus();
  return count;
}
