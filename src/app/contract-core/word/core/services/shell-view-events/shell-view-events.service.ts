import { DestroyRef, inject, Injectable, NgZone } from '@angular/core';
import type { DocxDocument } from '../../../engine/document';
import type { EditorView, ViewEvents } from '../../../engine/view';
import { FieldsTab } from '../../enums/fields-tab.enum';
import { ScheduleSlot } from '../../utils/schedule.util';
import { AppearanceService } from '../appearance/appearance.service';
import { AutosaveService } from '../autosave/autosave.service';
import { CollaborationService } from '../collaboration/collaboration.service';
import { CommentLayoutService } from '../comment-layout/comment-layout.service';
import { EditorCommandsService } from '../editor-commands/editor-commands.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FieldsUiService } from '../fields-ui/fields-ui.service';
import { FormControlsService } from '../form-controls/form-controls.service';
import { ShellMenuService } from '../shell-menu/shell-menu.service';
import { SigningService } from '../signing/signing.service';
import { TypingAssistService } from '../typing-assist/typing-assist.service';
import { HUGE_DOC_PAGES } from '../../../../shared/doc-scale.constants';
import { environment } from 'src/environments/environment';
import { FeedbackService } from '../feedback/feedback.service';
import { ViewEventsHost } from './models/shell-view-events.model';

/** Quiet time after the last edit before the thumbnail rail is drawn again. */
const THUMBS_DELAY_MS = 300;
/** While pagination is still running on a huge doc, wait longer before redrawing the thumb rail. */
const THUMBS_LAYOUT_DELAY_MS = 1200;

/** Wires what the engine's view reports (selection, edits, fields, menus, scrolling) to the editor's services. */
@Injectable()
export class ShellViewEventsService {
  private readonly session = inject(EditorSessionService);
  private readonly typing = inject(TypingAssistService);
  private readonly comments = inject(CommentLayoutService);
  private readonly collab = inject(CollaborationService);
  private readonly autosave = inject(AutosaveService);
  private readonly fieldsUi = inject(FieldsUiService);
  private readonly signing = inject(SigningService);
  private readonly menus = inject(ShellMenuService);
  private readonly appearance = inject(AppearanceService);
  private readonly formControls = inject(FormControlsService);
  private readonly commands = inject(EditorCommandsService);
  private readonly feedback = inject(FeedbackService);
  /** The page count the over-limit notice was last shown for, so it is not repeated on every layout. */
  private pageLimitNoticeAt = 0;
  private readonly zone = inject(NgZone);
  private readonly thumbsSlot = new ScheduleSlot();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.thumbsSlot.cancel());
  }

  /**
   * The events for a view of `doc`; `view` returns that view once it exists. The view runs outside
   * zone.js, so the events that open menus, dialogs or commands enter it again; the frequent ones
   * (selection, edits, scrolling, hover) only set signals.
   */
  create(host: ViewEventsHost, doc: DocxDocument, view: () => EditorView): ViewEvents {
    const s = this.session;
    s.layingOut.set(null);
    return {
      selection: () => {
        this.typing.refresh();
        s.syncFormat();
        s.syncZoom();
        this.comments.followCaret();
        this.comments.schedule();
        this.collab.caretMoved();
      },
      document: () => {
        this.autosave.changed();
        s.syncDocument(false);
        this.collab.changed();
        s.docTick.update(n => n + 1);
        if (host.rail()) {
          const laying = s.layingOut();
          const delay =
            laying !== null && laying >= HUGE_DOC_PAGES ? THUMBS_LAYOUT_DELAY_MS : THUMBS_DELAY_MS;
          this.thumbsSlot.after(() => host.rail() && host.renderThumbs(), delay);
        }
      },
      fields: id => {
        s.syncFields(doc.signatureFields);
        s.fieldTick.update(n => n + 1);
        if (id && this.fieldsUi.tab() === FieldsTab.Palette)
          this.fieldsUi.tab.set(FieldsTab.Inspector);
      },
      fieldClick: id => this.zone.run(() => this.signing.openFill(id)),
      menu: (x, y, page, ptX, ptY) =>
        this.zone.run(() => this.menus.openFieldMenu(x, y, page, ptX, ptY)),
      textMenu: (x, y) => this.zone.run(() => this.menus.openTextMenu(x, y)),
      objectMenu: (x, y) => this.zone.run(() => this.menus.openObjectMenu(x, y)),
      layout: (pages, done) => {
        s.layingOut.set(done ? null : pages);
        s.pageCount.set(pages);
        if (!done) return;
        this.checkPageLimit(pages);
        s.syncDocument(false);
        if (!host.rail()) return;
        this.thumbsSlot.cancel();
        host.renderThumbs();
      },
      scroll: page => {
        const was = s.currentPage();
        s.currentPage.set(page);
        this.comments.schedule();
        const rail = host.rail();
        if (!rail) return;
        view().markThumb(rail, page);
        if (page !== was) this.appearance.pageTurn(rail, page, page > was);
      },
      selectionEnd: () => s.paintSelection(),
      shortcut: e => this.zone.run(() => host.shortcut(e)),
      resized: () => host.onResize(),
      hover: pos => this.comments.hoverAt(pos),
      control: () => this.zone.run(() => this.formControls.clicked()),
      locked: reason => this.zone.run(() => this.formControls.locked(reason)),
      readOnly: () => this.zone.run(() => void s.refuseReadOnly()),
      overtype: on => this.zone.run(() => s.overtype.set(on)),
      picture: (file, at) => this.zone.run(() => this.commands.openInsertPicture(file, at)),
      equation: () => this.zone.run(() => this.commands.openEquation()),
    };
  }

  /** Tells the user once when the document passes the environment's page limit. */
  private checkPageLimit(pages: number): void {
    const max = environment.templateWordEditor.maxPages;
    if (pages <= max) {
      this.pageLimitNoticeAt = 0;
      return;
    }
    if (this.pageLimitNoticeAt) return;
    this.pageLimitNoticeAt = pages;
    this.zone.run(() => this.feedback.info('WORD_EDITOR_PAGE_LIMIT_REACHED', { pages, max }));
  }
}
