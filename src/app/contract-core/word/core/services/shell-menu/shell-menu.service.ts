import { inject, Injectable, signal } from '@angular/core';
import { clauseAndHelpItems, withRegistryKeys } from '../../../features/editor/menu-keys';
import {
  fieldMenu,
  objectMenu,
  textMenu,
  wordAtCaret,
} from '../../../features/editor/editor-menus';
import { runFieldMenuAction } from '../../../features/editor/field-menu-actions';
import { runSpellMenuAction } from '../../../features/editor/spell-menu-actions';
import { MenuState } from '../../../shared/ui/context-menu/context-menu.types';
import { EditorMode } from '../../enums/editor-mode.enum';
import { MenuAction, MenuPrefix } from '../../enums/menu-action.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { ClauseLockService } from '../clause-lock/clause-lock.service';
import { CommandRegistryService } from '../command-registry/command-registry.service';
import { CommentLayoutService } from '../comment-layout/comment-layout.service';
import { EditorCommandsService } from '../editor-commands/editor-commands.service';
import { EditorFeaturesService } from '../editor-features/editor-features.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { FormControlsService } from '../form-controls/form-controls.service';
import { GalleryService } from '../gallery/gallery.service';
import { I18nService } from '../i18n/i18n.service';
import { ReviewService } from '../review/review.service';
import { ListsService } from '../lists/lists.service';
import { ListGallery, ListMenuAction } from '../../enums/styles.enum';
import { SpellCheckerService } from '../spell-checker/spell-checker.service';
import { PasteOptionsService } from '../paste-options/paste-options.service';
import { PagePart } from '../../enums/editor-action.enum';
import { fieldAtCaret } from '../../../features/editor/field-at-caret';
import { runWordMenuAction, WordMenuDeps } from '../../../features/editor/word-menu-actions';

/** The editor's context menu: which items it offers at the caret, and what each one does. */
@Injectable()
export class ShellMenuService {
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly features = inject(EditorFeaturesService);
  private readonly spell = inject(SpellCheckerService);
  private readonly locks = inject(ClauseLockService);
  private readonly registry = inject(CommandRegistryService);
  private readonly formControls = inject(FormControlsService);
  private readonly comments = inject(CommentLayoutService);
  private readonly gallery = inject(GalleryService);
  private readonly lists = inject(ListsService);
  private readonly feedback = inject(FeedbackService);
  private readonly review = inject(ReviewService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);
  private readonly wordDeps: WordMenuDeps = {
    session: this.session,
    commands: this.commands,
    registry: this.registry,
    lists: this.lists,
    comments: this.comments,
    review: this.review,
    pasteOptions: inject(PasteOptionsService),
    feedback: this.feedback,
  };

  /** The open menu, or null. */
  readonly menu = signal<MenuState | null>(null);

  openTextMenu(x: number, y: number): void {
    const { editor: ed, view } = this.session;
    if (!ed || !view) return;
    const word = this.session.spellOn() ? wordAtCaret(ed) : null;
    const misspelled =
      word && !this.spell.check(word.text)
        ? { word: word.text, ideas: this.spell.suggest(word.text) }
        : null;
    const inMargin = view.inMargin(x, y);
    const zone = inMargin ? view.marginZone(x, y) : null;
    const commentId = this.comments.atCaret();
    const comment = commentId ? this.session.doc?.comments.find(c => c.id === commentId) : null;
    const items = textMenu(
      {
        editor: ed,
        canEdit: this.session.canEdit(),
        canComment: this.session.canComment(),
        canResolve: this.session.canResolve(),
        signatures: this.features.signatures(),
        canPlaceFields: this.features.signatures() && this.session.mode() === EditorMode.Edit,
        revisions: this.features.review() ? this.session.revisions() : [],
        page: view.currentPage(),
        misspelled,
        inMargin,
        character: this.features.characterDialog(),
        zone: zone === 'header' ? PagePart.Header : zone === 'footer' ? PagePart.Footer : null,
        bullets: this.lists.options(ListGallery.Bullet),
        numbering: this.lists.options(ListGallery.Number),
        styles: this.session.styleOptions(),
        currentStyle: this.session.fmt().style,
        field: fieldAtCaret(ed),
        comment: comment
          ? { id: comment.id, resolved: comment.done, mine: comment.author === this.session.author() }
          : null,
        cellSelection: view.cellSelection,
      },
      this.t
    );
    const locked = !!this.locks.clauseAtCaret();
    items.push(
      ...clauseAndHelpItems({ canEdit: this.session.canEdit(), inBody: !ed.story, locked }, this.t)
    );
    const pt = view.pointAt(x, y);
    this.menu.set({
      x,
      y,
      items: withRegistryKeys(items, this.registry),
      page: pt?.page ?? view.currentPage(),
      ptX: pt?.x ?? 100,
      ptY: pt?.y ?? 100,
    });
  }

  /** Right click on the field layer, at a point of a page. */
  openFieldMenu(x: number, y: number, page: number, ptX: number, ptY: number): void {
    const view = this.session.view;
    if (view) this.menu.set({ x, y, page, ptX, ptY, items: fieldMenu(view.store, this.t) });
  }

  /** Right click or long press on a drawing object: the actions its kind and place allow. */
  openObjectMenu(x: number, y: number): void {
    const s = this.session;
    const view = s.view;
    if (!view) return;
    s.syncFormat();
    const ctx = {
      turnable: s.objectTurnable(),
      canGroup: s.canGroup(),
      isGroup: s.isGroup(),
      isPicture: s.isPicture(),
      ocr: s.features.ocr(),
      isShape: s.isShape(),
      isChart: s.isChart(),
      isFontwork: s.isFontwork(),
      shapeText: s.shapeText(),
      floating: s.isFloating(),
      inBody: !!view.selectedObject && !!s.editor?.inBody(view.selectedObject),
      wrap: s.wrapValue(),
    };
    this.menu.set({
      x,
      y,
      page: view.currentPage(),
      ptX: 0,
      ptY: 0,
      items: withRegistryKeys(objectMenu(ctx, this.t), this.registry),
    });
  }

  close(): void {
    this.menu.set(null);
    this.session.focus();
  }

  run(action: string): void {
    const m = this.menu();
    this.menu.set(null);
    const { view, editor } = this.session;
    if (!m || !view || !editor) return;
    const s = view.store;
    const arg = (prefix: MenuPrefix) => action.slice(prefix.length);
    if (runFieldMenuAction(s, action, m, this.session.sound)) return view.focus();
    if (runWordMenuAction(action, this.wordDeps)) return;
    if (action === MenuAction.SelectPage)
      view.setSelection(s.fields.filter(f => f.page === m.page).map(f => f.id));
    else if (action === MenuAction.Painter && s.selection.size)
      view.painter = [...s.selection][0] ?? null;
    else if (action === MenuAction.Painter) this.session.togglePainter(false);
    else if (action === MenuAction.Paragraph) this.commands.openParagraph();
    else if (action === MenuAction.Character) this.commands.openCharacter();
    else if (action === MenuAction.Tabs) this.commands.openTabs();
    else if (action === MenuAction.Redact) this.commands.openRedact();
    else if (action === MenuAction.Synonyms) this.commands.openThesaurus();
    else if (action === MenuAction.Language) this.commands.openLanguage();
    else if (action === MenuAction.LinkOpen) this.commands.openLinkAtCaret();
    else if (action === MenuAction.LinkCopy) void this.commands.copyLinkAtCaret();
    else if (action === MenuAction.LinkRemove) this.session.run(e => e.removeLink());
    else if (action === MenuAction.RepeatAdd) this.session.run(e => e.addRepeatingItem());
    else if (action === MenuAction.RepeatRemove) this.session.run(e => e.removeRepeatingItem());
    else if (action === MenuAction.LegacyFormEdit) this.commands.openLegacyForm();
    else if (action === MenuAction.LegacyFormToggle) this.commands.toggleLegacyCheckAtCaret();
    else if (action === MenuAction.ListRestart) void this.lists.pick(ListGallery.Number, ListMenuAction.Restart);
    else if (action === MenuAction.ListContinue) void this.lists.pick(ListGallery.Number, ListMenuAction.Continue);
    else if (action === MenuAction.ControlProperties) return this.formControls.openProperties();
    else if (action === MenuAction.Cut || action === MenuAction.CopyText)
      void view.copySelection(action === MenuAction.Cut);
    else if (action === MenuAction.PasteText) void view.pasteClipboard();
    else if (action === MenuAction.PastePlain) void view.pastePlainText();
    else if (action === MenuAction.Comment) return this.comments.start();
    else if (action === MenuAction.Shortcuts)
      return void this.session.openSide(SidePanel.Shortcuts);
    else if (action === MenuAction.LockClause) this.locks.lockSelection();
    else if (action === MenuAction.UnlockClause) return void this.locks.requestUnlock();
    else if (action === MenuAction.Placeholder) this.session.side.set(SidePanel.Placeholders);
    else if (action === MenuAction.SaveToGallery) return this.gallery.beginSave();
    else if (action === MenuAction.Field) {
      s.create('Text', m.page, m.ptX, m.ptY);
      this.feedback.info('WORD_EDITOR_MSG_SIGNATURE_FIELD_ADDED');
    } else if (action === MenuAction.PageField) this.commands.pageNumber();
    else if (action.startsWith(MenuPrefix.Table))
      return this.commands.tableAction(arg(MenuPrefix.Table));
    else if (action.startsWith(MenuPrefix.Object))
      return void this.commands.objectAction(arg(MenuPrefix.Object));
    else if (action.startsWith(MenuPrefix.Page))
      return this.commands.pageAction(arg(MenuPrefix.Page));
    else if (action.startsWith(MenuPrefix.Accept) || action.startsWith(MenuPrefix.Reject)) {
      const r = this.session.revisions().find(x => x.key === arg(MenuPrefix.Accept));
      if (r) this.review.resolve(r, action.startsWith(MenuPrefix.Accept));
    } else runSpellMenuAction(action, this.session, this.spell, this.feedback);
    view.focus();
  }
}
