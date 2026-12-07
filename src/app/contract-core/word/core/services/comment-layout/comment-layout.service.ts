import { inject, Injectable, signal } from '@angular/core';
import type { Editor } from '../../../engine/editor';
import { Pos } from '../../../engine/model';
import { Draft, QuickAddSpot, Thread } from '../../models/comment-thread.models';
import { StepDirection } from '../../enums/editor-action.enum';
import { GUTTER } from '../../../shared/constants/balloons.constants';
import { ScheduleSlot } from '../../utils/schedule.util';
import { EditorSessionService } from '../editor-session/editor-session.service';
import type { CommentSpan } from './models/comment-layout.model';
import { ZOOM_FIT } from '../editor-session/constants/editor-session-types.constants';
import { FeedbackService } from '../feedback/feedback.service';
import { SoundService } from '../sound/sound.service';
import { Cue } from '../../enums/cue.enum';

/** Page width kept for balloons while the page is fitted to the width. */
const FIT_PAGE_WIDTH = 560;
const SURFACE_PADDING = 24;
/** From this many pages, balloons are measured after a pause instead of on every frame. */
const LARGE_DOC_PAGES = 40;
const LARGE_DOC_LAYOUT_MS = 120;

/** True when two balloon lists would draw the same, so the balloon layer is not re-rendered. */
function sameThreads(a: Thread[], b: Thread[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((t, i) => {
    const u = b[i];
    return t.id === u.id && t.top === u.top && t.x === u.x && t.mid === u.mid && t.pageLeft === u.pageLeft && t.text === u.text && t.done === u.done
      && t.quote === u.quote && t.edited === u.edited && t.author === u.author && t.date === u.date && t.replies.length === u.replies.length
      && t.replies.every((r, k) => r.id === u.replies[k].id && r.text === u.replies[k].text && r.edited === u.replies[k].edited);
  });
}

/** The floating add-comment button sits this far above the selection's last line. */
const QUICK_ADD_RISE = 38;

/**
 * Comments on the page, as Word's markup area: where each balloon sits beside its line, the draft
 * being written, the comment that follows the caret or the mouse, and the floating add button
 * beside a selection. Layout runs once per frame on the scrolling page host.
 */
@Injectable()
export class CommentLayoutService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly sound = inject(SoundService);
  private readonly slot = new ScheduleSlot();
  private host: HTMLElement | null = null;
  private draftSel: { anchor: Pos; focus: Pos } | null = null;
  /** Comment spans of the body, valid while the editor, its body and its change count are the same. */
  private spanCache: { editor: Editor; body: object; changes: number; spans: CommentSpan[] } | null = null;
  /** The last layout (or a draft) drew a comment highlight that a later layout must clear. */
  private highlighted = false;
  readonly threads = signal<Thread[]>([]);
  readonly draft = signal<Draft | null>(null);
  readonly narrow = signal(false);
  /** The comment under the mouse, on its card or on its text. */
  readonly hovered = signal<string | null>(null);
  readonly quickAdd = signal<QuickAddSpot | null>(null);
  /** A card that should take the keyboard once it is drawn (previous / next comment). */
  readonly focusRequest = signal<string | null>(null);

  /** The scrolling element that holds the pages. */
  attach(host: HTMLElement): void {
    this.host = host;
  }

  dispose(): void {
    this.slot.cancel();
    this.host = null;
  }

  schedule(): void {
    // Long documents measure balloons once typing pauses rather than on every frame.
    if ((this.session.view?.pageCount ?? 0) >= LARGE_DOC_PAGES) this.slot.after(() => this.layout(), LARGE_DOC_LAYOUT_MS);
    else this.slot.frame(() => this.layout());
  }

  clearDraft(): void {
    this.draft.set(null);
    this.draftSel = null;
  }

  /**
   * Opens a draft balloon where the person chose, as Word does: on the selection; with only a caret
   * on the word at the caret; between words or in an empty paragraph, at the caret itself.
   */
  start(): void {
    const { editor: ed, view } = this.session;
    if (!ed || !view) return;
    if (!this.session.canComment()) return this.feedback.info('WORD_EDITOR_MSG_COMMENT_VIEW_MODE');
    if (ed.story) return this.feedback.info('WORD_EDITOR_MSG_COMMENT_BODY_ONLY');
    let [a, b] = ed.ordered();
    if (ed.collapsed) {
      const p = ed.para(a.pid);
      const [x, y] = ed.wordRange(p, a.off);
      a = { pid: p.id, off: x };
      b = { pid: p.id, off: y };
    }
    const at = view.anchor(a);
    if (!at) return;
    this.draftSel = { anchor: a, focus: b };
    this.session.activeComment.set(null);
    this.quickAdd.set(null);
    this.draft.set({ top: at.top, x: at.x, mid: (at.top + at.bottom) / 2, pageLeft: at.pageLeft, quote: '' });
    view.highlight([{ from: a, to: b }]);
    this.highlighted = true;
    this.schedule();
  }

  post(text: string): void {
    const ed = this.session.editor;
    if (!ed || !this.draftSel) return;
    ed.setSelection(this.draftSel.anchor, this.draftSel.focus);
    ed.author = this.session.author();
    const id = ed.addComment(text);
    this.clearDraft();
    this.session.activeComment.set(id);
    this.feedback.info('WORD_EDITOR_MSG_COMMENT_ADDED');
    this.sound.play(Cue.Pop);
    this.session.focus();
  }

  cancel(): void {
    this.clearDraft();
    this.schedule();
    this.session.focus();
  }

  focus(id: string | null): void {
    this.session.activeComment.set(id);
    this.schedule();
  }

  /** Marks a comment's card and text while the mouse is over either. */
  hover(id: string | null): void {
    if (this.hovered() === id) return;
    this.hovered.set(id);
    this.schedule();
  }

  /** The mouse moved over commented text: the innermost visible comment there is hovered. */
  hoverAt(pos: Pos | null): void {
    const ed = this.session.editor;
    if (!ed || !pos) return this.hover(null);
    const shown = new Set(this.threads().map((t) => t.id));
    const under = this.spans(ed).filter((s) => shown.has(s.id) && ed.compare(s.from, pos) <= 0 && ed.compare(pos, s.to) <= 0);
    // Spans come in the order they end, so the innermost is the one starting last (ending first on a tie).
    const inner = (a: (typeof under)[number], b: (typeof under)[number]) => {
      const start = ed.compare(a.from, b.from);
      return start > 0 || (start === 0 && ed.compare(a.to, b.to) < 0);
    };
    const hit = under.reduce<(typeof under)[number] | undefined>((best, s) => (!best || inner(s, best) ? s : best), undefined);
    this.hover(hit?.id ?? null);
  }

  /** Focuses a comment: its text scrolls into view and is selected, its card takes the keyboard. */
  goTo(id: string, takeFocus = false): void {
    const r = this.session.editor?.commentRange(id);
    if (r) this.session.view?.reveal(r.para, r.start, r.end);
    this.session.activeComment.set(id);
    if (takeFocus) this.focusRequest.set(id);
    this.schedule();
  }

  /** Clicking a card brings its text into view without moving the caret. */
  revealText(id: string): void {
    const ed = this.session.editor;
    const span = ed && this.spans(ed).find((s) => s.id === id);
    if (span) this.session.view?.revealPos(span.from);
  }

  /** Previous or next shown comment from the caret, wrapping around. */
  step(dir: StepDirection): void {
    const ed = this.session.editor;
    if (!ed || ed.story) return;
    const shown = new Set(this.visibleIds());
    const spans = this.spans(ed).filter((s) => shown.has(s.id));
    if (!spans.length) return this.feedback.info('WORD_EDITOR_MSG_NO_COMMENTS');
    const at = ed.sel.focus;
    const active = this.session.activeComment();
    const i = spans.findIndex((s) => s.id === active);
    const next = i >= 0
      ? spans[(i + (dir === StepDirection.Forward ? 1 : -1) + spans.length) % spans.length]
      : dir === StepDirection.Forward
        ? spans.find((s) => ed.compare(s.from, at) > 0) ?? spans[0]
        : [...spans].reverse().find((s) => ed.compare(s.to, at) < 0) ?? spans[spans.length - 1];
    this.goTo(next.id, true);
  }

  /** The comment whose text holds the caret becomes the focused balloon. */
  followCaret(): void {
    const ed = this.session.editor;
    if (!ed || ed.story || !this.session.comments().length) return;
    const shown = new Set(this.visibleIds());
    const at = ed.sel.focus;
    const hit = this
      .spans(ed)
      .filter((s) => shown.has(s.id) && ed.compare(s.from, at) <= 0 && ed.compare(at, s.to) <= 0)
      .pop();
    if (hit) this.session.activeComment.set(hit.id);
    else if (this.session.activeComment() && !this.draft()) this.session.activeComment.set(null);
  }

  /** The id of the innermost shown comment whose text holds the caret, or null. */
  atCaret(): string | null {
    const ed = this.session.editor;
    if (!ed || ed.story || !this.session.comments().length) return null;
    const shown = new Set(this.visibleIds());
    const at = ed.sel.focus;
    const hits = this.spans(ed).filter((s) => shown.has(s.id) && ed.compare(s.from, at) <= 0 && ed.compare(at, s.to) <= 0);
    return hits[0]?.id ?? null;
  }

  /** The body's comment spans, in the order they end; shared by every reader until the next change. */
  private spans(ed: Editor): CommentSpan[] {
    const c = this.spanCache;
    if (c && c.editor === ed && c.body === ed.doc.body && c.changes === ed.changes) return c.spans;
    const spans = ed.commentSpans();
    this.spanCache = { editor: ed, body: ed.doc.body, changes: ed.changes, spans };
    return spans;
  }

  /** Top-level comments drawn on the page: resolved ones only while they are shown. */
  private visibleIds(): string[] {
    const all = this.session.showResolved();
    return this.session.comments().filter((c) => all || !c.done).map((c) => c.id);
  }

  /**
   * Places every comment beside its line. Wide screens keep a gutter beside the pages for
   * balloons; narrow ones show markers inside the page margin instead.
   */
  private layout(again = true): void {
    const { editor: ed, view } = this.session;
    const host = this.host;
    if (!ed || !view || !host) return;
    if (this.idle(ed.collapsed, view.gutter)) return;
    // Balloons need room beside the page; a fitted page shrinks to make that room.
    const pageWidth = this.session.zoom() === ZOOM_FIT ? FIT_PAGE_WIDTH : view.pageWidth;
    const narrow = host.clientWidth - SURFACE_PADDING < pageWidth + GUTTER;
    this.narrow.set(narrow);
    const spans = new Map(this.spans(ed).map((s) => [s.id, s]));
    const shown = new Set(this.visibleIds());
    const threads: Thread[] = [];
    for (const c of this.session.comments()) {
      const s = spans.get(c.id);
      const at = shown.has(c.id) && s && view.anchor(s.from);
      if (!at) continue;
      threads.push({
        id: c.id, author: c.author, date: c.date, text: c.text, done: c.done, quote: c.quote, edited: !!c.edited,
        replies: c.replies.map((r) => ({ id: r.id, author: r.author, date: r.date, text: r.text, edited: !!r.edited })),
        top: at.top, x: at.x, mid: (at.top + at.bottom) / 2, pageLeft: at.pageLeft,
      });
    }
    const gutter = !narrow && (threads.length > 0 || !!this.draft()) ? GUTTER : 0;
    if (view.gutter !== gutter) {
      view.gutter = gutter;
      host.classList.toggle('wce-with-balloons', gutter > 0);
      if (this.session.zoom() === ZOOM_FIT) view.setScale(view.fitWidth());
      this.session.syncZoom();
      // The pages moved; measure again once they settled.
      if (again) {
        this.slot.frame(() => this.layout(false));
        return;
      }
    }
    const d = this.draft();
    if (d && this.draftSel) {
      const at = view.anchor(this.draftSel.anchor);
      if (at && (at.top !== d.top || at.pageLeft !== d.pageLeft || at.x !== d.x)) this.draft.set({ ...d, top: at.top, x: at.x, mid: (at.top + at.bottom) / 2, pageLeft: at.pageLeft });
    }
    if (!sameThreads(this.threads(), threads)) this.threads.set(threads);
    this.placeQuickAdd();
    const active = this.session.activeComment();
    const s = d && this.draftSel ? { from: this.draftSel.anchor, to: this.draftSel.focus } : active ? spans.get(active) : null;
    view.highlight(s ? [{ from: s.from, to: s.to }] : []);
    const hovered = this.hovered();
    const h = hovered && hovered !== active ? spans.get(hovered) : null;
    view.highlight(h ? [{ from: h.from, to: h.to }] : [], 'dx-hl-hover');
    this.highlighted = !!s || !!h;
  }

  /** Nothing to place, open or clear: no comments, no draft, no selection button, no balloon gutter. */
  private idle(collapsed: boolean, gutter: number): boolean {
    return (
      collapsed &&
      gutter === 0 &&
      !this.highlighted &&
      !this.draft() &&
      !this.quickAdd() &&
      !this.threads().length &&
      !this.session.comments().length
    );
  }

  /** The add button follows a body selection while comments can be written. */
  private placeQuickAdd(): void {
    const { editor: ed, view } = this.session;
    const at = ed && view && !ed.collapsed && !ed.story && !this.draft() && this.session.canComment() ? view.anchor(ed.ordered()[1]) : null;
    const spot = at ? { top: Math.max(0, at.top - QUICK_ADD_RISE), x: at.x } : null;
    const cur = this.quickAdd();
    if (spot?.top !== cur?.top || spot?.x !== cur?.x) this.quickAdd.set(spot);
  }
}
