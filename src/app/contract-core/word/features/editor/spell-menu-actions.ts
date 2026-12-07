import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { EditorSessionService } from '../../core/services/editor-session/editor-session.service';
import { FeedbackService } from '../../core/services/feedback/feedback.service';
import { SpellCheckerService } from '../../core/services/spell-checker/spell-checker.service';
import { wordAtCaret } from './editor-menus';

/** Runs a spelling item from the text context menu. False when the action belongs to someone else. */
export function runSpellMenuAction(action: string, session: EditorSessionService, spell: SpellCheckerService, feedback: FeedbackService): boolean {
  const { editor, view } = session;
  if (!editor || !view) return false;
  if (action.startsWith(MenuPrefix.Spell)) {
    const w = wordAtCaret(editor);
    if (w) session.run((e) => e.replaceOne(w.para, w.start, w.end, action.slice(MenuPrefix.Spell.length)));
  } else if (action === MenuAction.AddDictionary || action === MenuAction.Ignore) {
    const w = wordAtCaret(editor);
    if (!w) return true;
    if (action === MenuAction.AddDictionary) {
      spell.add(w.text);
      feedback.info('WORD_EDITOR_MSG_ADDED_TO_DICTIONARY', { word: w.text });
    } else spell.ignore(w.text);
    view.drawSpelling(true);
  } else return false;
  return true;
}
