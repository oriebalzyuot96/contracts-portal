/** Runs the context-menu items Word has that the older editor menu did not. */
import { MenuAction, MenuPrefix } from '../../core/enums/menu-action.enum';
import { InsertAction, PagePart, ReferenceAction } from '../../core/enums/editor-action.enum';
import { SidePanel } from '../../core/enums/side-panel.enum';
import { ListGallery, ListMenuAction, StyleAction } from '../../core/enums/styles.enum';
import { CommandId } from '../../core/services/command-registry/enums/command-id.enum';
import type { CommandRegistryService } from '../../core/services/command-registry/command-registry.service';
import type { CommentLayoutService } from '../../core/services/comment-layout/comment-layout.service';
import type { EditorCommandsService } from '../../core/services/editor-commands/editor-commands.service';
import type { EditorSessionService } from '../../core/services/editor-session/editor-session.service';
import type { FeedbackService } from '../../core/services/feedback/feedback.service';
import type { ListsService } from '../../core/services/lists/lists.service';
import type { PasteOptionsService } from '../../core/services/paste-options/paste-options.service';
import type { ReviewService } from '../../core/services/review/review.service';
import { pickFile } from '../../core/utils/pick-file.util';
import { paragraphLength, walkParagraphs } from '../../engine/model';
import { WrapKind } from '../../engine/objects.enum';
import { PasteMode } from '../../engine/paste-html';
import { selectSimilar } from '../../engine/similar';
import { fieldAtCaret } from './field-at-caret';
import { wordAtCaret } from './editor-menus';
import { listKindOf } from './text-menu-parts';

const IMAGE_TYPES = 'image/png,image/jpeg,image/gif,image/webp,image/bmp';

export interface WordMenuDeps {
  session: EditorSessionService;
  commands: EditorCommandsService;
  registry: CommandRegistryService;
  lists: ListsService;
  comments: CommentLayoutService;
  review: ReviewService;
  pasteOptions: PasteOptionsService;
  feedback: FeedbackService;
}

/** Runs one item; false when the action belongs to another runner. */
export function runWordMenuAction(action: string, d: WordMenuDeps): boolean {
  return runPrefixed(action, d) || runTextAction(action, d) || runObjectAction(action, d);
}

function runPrefixed(action: string, d: WordMenuDeps): boolean {
  const { session, commands, lists } = d;
  if (action.startsWith(MenuPrefix.List)) {
    const [gallery, ...rest] = action.slice(MenuPrefix.List.length).split(':');
    const value = rest.join(':');
    if (value === 'none') session.run(e => e.toggleList(gallery === ListGallery.Bullet ? 'bullet' : 'number'));
    else void lists.pick(gallery as ListGallery, value);
  } else if (action.startsWith(MenuPrefix.Style)) commands.setStyle(action.slice(MenuPrefix.Style.length));
  else if (action.startsWith(MenuPrefix.CellAlign)) {
    const [v, h] = action.slice(MenuPrefix.CellAlign.length).split('-');
    if (session.untracked()) return true;
    session.run(e =>
      e.group(() => {
        e.tableProperties({ vAlign: v as 'top' | 'center' | 'bottom' });
        e.setAlignment(h === 'start' ? 'left' : h === 'end' ? 'right' : 'center');
      })
    );
  } else if (action.startsWith(MenuPrefix.Wrap)) void commands.setWrap(action.slice(MenuPrefix.Wrap.length) as WrapKind);
  else return false;
  return true;
}

function runTextAction(action: string, d: WordMenuDeps): boolean {
  const { session, commands, registry, lists, comments, review, feedback } = d;
  const ed = session.editor;
  const view = session.view;
  if (!ed || !view) return false;
  const listGallery = () => (listKindOf(ed) === 'bullet' ? ListGallery.Bullet : ListGallery.Number);
  switch (action) {
    case MenuAction.PasteMerge:
      void view.pasteClipboard().then(() => d.pasteOptions.current() && d.pasteOptions.choose(PasteMode.Match));
      return true;
    case MenuAction.PasteSpecial:
      return registry.run(CommandId.PasteSpecial) || true;
    case MenuAction.Search: {
      const text = ed.collapsed ? (wordAtCaret(ed)?.text ?? '') : ed.selectedText();
      if (text.trim()) session.findQuery.set(text.trim());
      session.openSide(SidePanel.Find);
      return true;
    }
    case MenuAction.SelectSimilar:
      if (!selectSimilar(ed, 'alike')) feedback.info('WORD_EDITOR_MENU_SELECT_NONE');
      session.syncFormat();
      session.focus();
      return true;
    case MenuAction.ListSetValue:
      void lists.pick(ListGallery.Number, ListMenuAction.SetValue);
      return true;
    case MenuAction.ListIndents:
      void lists.pick(listGallery(), ListMenuAction.Define);
      return true;
    case MenuAction.IndentLess:
    case MenuAction.IndentMore:
      session.run(e => e.indent(action === MenuAction.IndentMore ? 1 : -1));
      return true;
    case MenuAction.LinkInsert:
    case MenuAction.LinkEdit:
      return registry.run(CommandId.Link) || true;
    case MenuAction.Bookmark:
      commands.referenceAction(ReferenceAction.Bookmark);
      return true;
    case MenuAction.CrossReference:
      commands.referenceAction(ReferenceAction.CrossRef);
      return true;
    case MenuAction.FieldUpdate:
      commands.updateFields();
      return true;
    case MenuAction.FieldEdit:
      commands.insertAction(InsertAction.Field);
      return true;
    case MenuAction.FieldCodes: {
      const field = fieldAtCaret(ed);
      if (field) feedback.info('WORD_EDITOR_MENU_FIELD_CODE_SHOWN', { code: `{ ${field.code} }` });
      return true;
    }
    case MenuAction.NewStyle:
      commands.setStyle(StyleAction.New);
      return true;
    case MenuAction.StylesPane:
      commands.setStyle(StyleAction.Manage);
      return true;
    case MenuAction.SelectCell: {
      const cell = ed.cellAt();
      const paras = cell ? [...walkParagraphs(cell.cell.blocks)] : [];
      const last = paras[paras.length - 1];
      if (last) ed.setSelection({ pid: paras[0].id, off: 0 }, { pid: last.id, off: paragraphLength(last) });
      session.focus();
      return true;
    }
    case MenuAction.EditHeader:
    case MenuAction.EditFooter:
      commands.editPart(action === MenuAction.EditHeader ? PagePart.Header : PagePart.Footer);
      return true;
    case MenuAction.CloseHeaderFooter:
      commands.exitStory();
      return true;
  }
  const comment = comments.atCaret();
  if (!comment) return false;
  if (action === MenuAction.CommentReply) comments.goTo(comment, true);
  else if (action === MenuAction.CommentResolve) review.resolveComment(comment, !session.doc?.comments.find(c => c.id === comment)?.done);
  else if (action === MenuAction.CommentDelete) review.deleteComment(comment);
  else return false;
  return true;
}

function runObjectAction(action: string, d: WordMenuDeps): boolean {
  const { session, commands } = d;
  const view = session.view;
  const ref = view?.selectedObject;
  if (action === MenuAction.AltText || action === MenuAction.SizePosition) {
    if (!ref || session.refuseReadOnly()) return true;
    if (action === MenuAction.AltText) session.pictureDialog.set(ref);
    else session.shapeDialog.set(ref);
    return true;
  }
  if (action !== MenuAction.ChangePicture) return false;
  if (!ref || !view || session.refuseReadOnly() || session.untracked()) return true;
  const box = view.objects.box(ref);
  const wrap = session.wrapValue();
  void pickFile(IMAGE_TYPES).then(async file => {
    if (!file) return;
    commands.removeSelected();
    await commands.insertImage(file, {
      size: box ? { w: box.w, h: box.h } : undefined,
      wrap,
      at: box && wrap !== WrapKind.Inline ? { x: box.x, y: box.y } : null,
    });
  });
  return true;
}
