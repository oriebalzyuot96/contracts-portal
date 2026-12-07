import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { MentionsService } from '../../../core/services/mentions/mentions.service';
import { authorColor } from '../../../engine/author-color';
import { CommentLayoutService } from '../../../core/services/comment-layout/comment-layout.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ReviewService } from '../../../core/services/review/review.service';
import { keepEditorFocus } from '../../../core/utils/focus.util';
import { BalloonAnchor, Thread } from '../../../core/models/comment-thread.models';
import { GUTTER } from '../../../shared/constants/balloons.constants';
import { TranslatePipe } from '@ngx-translate/core';
import { NgTemplateOutlet } from '@angular/common';
import { ViewportService } from '../../../core/services/viewport/viewport.service';
import { BottomSheet } from '../../../shared/ui/bottom-sheet/bottom-sheet.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Button } from '../../../shared/ui/button/button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { CommentCard } from '../comment-card/comment-card.component';
import { CommentDraft } from '../comment-draft/comment-draft.component';
import { BalloonLink } from './balloon-link/balloon-link.component';

const GAP = 8;
/** Id the draft balloon carries in the layout pass. */
const DRAFT_ID = '__draft';
/** Where the connector meets a card, below its top edge. */
const LINK_DROP = 18;
/** The floating add button is centred on the selection end. */
const QUICK_ADD_HALF = 17;

/**
 * Word's markup area: wide screens get balloons in the margin beside the anchored line, stacked so
 * they never overlap, each with a dashed connector to its own anchor; narrow ones get small markers
 * that open the thread in a bottom sheet on phones and tablets, and in a dialog on a desktop. A floating button beside a selection adds a comment.
 */
@Component({
  selector: 'dc-wce-comment-balloons',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BottomSheet, Button, CommentCard, CommentDraft, Dialog, Icon, NgTemplateOutlet, TranslatePipe, BalloonLink],
  host: { class: 'wce-balloons', '[class.wce-narrow]': 'comments.narrow()' },
  templateUrl: './comment-balloons.component.html',
  styleUrl: './comment-balloons.component.scss',
})
export class CommentBalloons {
  protected readonly session = inject(EditorSessionService);
  protected readonly mentions = inject(MentionsService);
  protected readonly comments = inject(CommentLayoutService);
  protected readonly review = inject(ReviewService);
  /** A thread opened from a marker shows in a bottom sheet on phones and tablets, in a dialog otherwise. */
  protected readonly viewport = inject(ViewportService);
  /** Thread opened from a marker in the bottom sheet; only a tap on a marker opens it. */
  protected readonly sheet = signal<string | null>(null);
  protected readonly color = authorColor;
  protected readonly draftId = DRAFT_ID;
  protected readonly keepFocus = keepEditorFocus;
  protected readonly quickHalf = QUICK_ADD_HALF;
  private readonly layer = viewChild<ElementRef<HTMLElement>>('layer');
  private readonly link = viewChild(BalloonLink);

  constructor() {
    // Stacks the cards: the focused one sits at its line, the others make way above and below it.
    afterRenderEffect(() => {
      this.comments.threads();
      const draft = this.comments.draft();
      const active = this.session.activeComment();
      const narrow = this.comments.narrow();
      const layer = this.layer()?.nativeElement;
      if (!layer) return;
      const cards = Array.from(layer.querySelectorAll<HTMLElement>(':scope > [data-top]'));
      const items = cards
        .map((el) => ({ el, want: +el.dataset['top']!, h: el.offsetHeight, w: el.offsetWidth, top: 0 }))
        .sort((a, b) => a.want - b.want);
      const pivot = Math.max(0, items.findIndex((i) => i.el.dataset['id'] === (draft ? DRAFT_ID : active)));
      const at = items[pivot];
      if (at) {
        at.top = Math.max(0, at.want);
        for (let i = pivot + 1; i < items.length; i++) items[i].top = Math.max(items[i].want, items[i - 1].top + items[i - 1].h + GAP);
        for (let i = pivot - 1; i >= 0; i--) items[i].top = Math.min(items[i].want, items[i + 1].top - items[i].h - GAP);
        // Cards pushed above the first page come back down.
        const shift = Math.max(0, -Math.min(...items.map((i) => i.top)));
        for (const i of items) i.el.style.top = `${i.top + shift}px`;
      }
      // Every card keeps a connector to its own anchor; the focused one is drawn stronger.
      // Scene maths: the lines run in the pages' physical coordinates.
      const path = ({ el: t, w }: { el: HTMLElement; w: number }) => {
        const cardRight = parseFloat(t.style.left) + w;
        return `M${t.dataset['x']} ${t.dataset['mid']}H${t.dataset['page']}L${cardRight} ${parseFloat(t.style.top) + LINK_DROP}`;
      };
      const focusId = draft ? DRAFT_ID : active;
      const lines = narrow ? [] : items;
      this.link()?.draw(
        lines.filter((i) => i.el.dataset['id'] !== focusId).map(path).join(''),
        lines.filter((i) => i.el.dataset['id'] === focusId).map(path).join(''),
      );
    });
    // Previous / next comment hands the keyboard to the card (or opens it on phones).
    afterRenderEffect(() => {
      const id = this.comments.focusRequest();
      if (!id) return;
      this.comments.focusRequest.set(null);
      if (this.comments.narrow()) {
        this.sheet.set(id);
        return;
      }
      const card = this.layer()?.nativeElement.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
      card?.focus({ preventScroll: true });
    });
  }

  protected left(t: BalloonAnchor) {
    return this.comments.narrow() ? t.pageLeft + 4 : t.pageLeft - GUTTER + 12;
  }

  /** Clicking a card focuses it and brings its text into view. */
  protected open(id: string) {
    if (this.session.activeComment() !== id) this.comments.focus(id);
    this.comments.revealText(id);
  }

  protected readonly sheetThread = computed<Thread | null>(
    () => this.comments.threads().find((t) => t.id === this.sheet()) ?? null
  );

  protected openSheet(id: string) {
    this.sheet.set(id);
    this.comments.focus(id);
  }

  protected closeSheet() {
    if (this.comments.draft()) this.comments.cancel();
    this.sheet.set(null);
    this.comments.focus(null);
  }

  protected removed(id: string) {
    this.review.deleteComment(id);
    if (this.sheet() === id) this.sheet.set(null);
  }
}
