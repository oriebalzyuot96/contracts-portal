import { inject, Injectable, signal } from '@angular/core';
import type { DictationLang } from '../../../engine/dictation-text';
import type { Editor } from '../../../engine/editor';
import { Paragraph, paragraphLength, paragraphText } from '../../../engine/model';
import { spokenNumbers } from '../../../engine/spoken-numbers';
import {
  HeardCommand,
  parseVoiceCommand,
  VoiceAction,
  voiceAnswer,
  VoiceCommand,
} from '../../../engine/voice-commands';
import {
  clauseAt,
  clauseStarts,
  FillChoice,
  matchFill,
  spokenIndex,
  spokenPlaceholderNames,
  splitReplace,
  tableStarts,
} from '../../../engine/voice-targets';
import { businessPlaceholders } from '../../../features/editor/editor.options';
import { Cue } from '../../enums/cue.enum';
import { StepDirection } from '../../enums/editor-action.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { EditorCommandsService } from '../editor-commands/editor-commands.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import { ReadAloudService } from '../read-aloud/read-aloud.service';
import { ReviewService } from '../review/review.service';
import { SoundService } from '../sound/sound.service';
import type { VoiceChip, PendingReplace } from './models/voice-actions.model';

/** The voice find matches as the find panel does by default: ignoring case and Arabic diacritics. */
const FIND_OPTIONS = { ignoreDiacritics: true };
/** The overlay class the replace preview marks its matches with. */
const PREVIEW_CLASS = 'dx-hl';
/** Words people put between a placeholder's name and its value («رقم العقد هو ١٢», "city is Riyadh"). */
const VALUE_LEAD = /^(?:is|=|:|هو|هي)\s+/iu;

/**
 * The voice commands that read, move, fill, comment, review, find and replace. Each change is one
 * undo step through the same editor path as its button, and refused where the mode does not allow it.
 */
@Injectable()
export class VoiceActionsService {
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly reader = inject(ReadAloudService);
  private readonly review = inject(ReviewService);
  private readonly sound = inject(SoundService);

  readonly chip = signal<VoiceChip | null>(null);
  private pending: PendingReplace | null = null;

  private readonly actions: Partial<
    Record<VoiceAction, (c: VoiceCommand, lang: DictationLang) => void>
  > = {
    readClause: (c, lang) => this.readClause(c.name ?? '', lang),
    readComments: () => this.reader.readComments(),
    readComment: () => this.reader.readComment(),
    readPage: () => this.reader.readPage(),
    readSelection: () => this.reader.readSelection(),
    stopReading: () => this.reader.stop(),
    goToPage: (c, lang) => this.goToPage(spokenIndex(c.name ?? '', lang)),
    nextClause: () => this.stepClause(StepDirection.Forward),
    prevClause: () => this.stepClause(StepDirection.Back),
    docStart: () => this.docEdge(false),
    docEnd: () => this.docEdge(true),
    nextTable: () => this.nextTable(),
    fill: c => this.fill(c.name ?? '', c.value ?? ''),
    addComment: (c, lang) => this.addComment(spokenNumbers(c.name ?? '', lang)),
    acceptChange: () => this.resolveHere(true),
    rejectChange: () => this.resolveHere(false),
    nextChange: () => this.review.stepChange(StepDirection.Forward),
    acceptAll: () => this.review.resolveAll(true),
    rejectAll: () => this.review.resolveAll(false),
    find: c => this.find(c.name ?? ''),
    replace: (c, lang) => this.previewReplace(c.name ?? '', lang),
  };

  handles(action: VoiceAction): boolean {
    return action in this.actions;
  }

  run(command: VoiceCommand, lang: DictationLang) {
    this.actions[command.action]?.(command, lang);
  }

  /**
   * The command a finished phrase gives: one from the command table, or a phrase that starts
   * with the name of one of the document's placeholders («اسم الطرف الأول أحمد محمد»), which fills it.
   * «املأ» / "fill" without a placeholder name it knows is ordinary text.
   */
  parse(phrase: string, lang: DictationLang): HeardCommand | null {
    const heard = parseVoiceCommand(phrase, lang);
    if (heard && heard.command.action !== 'fill') return heard;
    const hit = matchFill(heard ? (heard.command.name ?? '') : phrase, this.fillChoices());
    if (!hit) return null;
    const value = spokenNumbers(hit.value.replace(VALUE_LEAD, ''), lang).trim();
    return value ? { before: '', command: { action: 'fill', name: hit.key, value } } : null;
  }

  /** «نعم» or «لا» to the question asked: true when the phrase answered it. Anything else drops the question. */
  answer(phrase: string, lang: DictationLang): boolean {
    if (!this.pending) return false;
    const said = voiceAnswer(phrase, lang);
    if (!said) {
      this.cancelReplace(false);
      return false;
    }
    if (said === 'yes') this.confirmReplace();
    else this.cancelReplace(true);
    return true;
  }

  /** The chip's Undo: steps back over the command while nothing changed since. */
  undoChip() {
    const c = this.chip();
    this.chip.set(null);
    if (c?.undoAt !== undefined && this.session.editor?.changes === c.undoAt) this.commands.undo();
    else this.feedback.info('WORD_EDITOR_DICTATE_PHRASE_GONE');
  }

  confirmReplace() {
    const p = this.pending;
    this.clearPreview();
    if (!p) return;
    let n = 0;
    this.session.run(e => (n = e.replaceAll(p.find, p.write, FIND_OPTIONS)));
    if (!n) return;
    this.feedback.info('WORD_EDITOR_MSG_REPLACED', { n });
    this.chip.set({
      key: 'WORD_EDITOR_VOICE_REPLACED',
      params: { n, find: p.find, write: p.write },
      undoAt: this.session.editor?.changes,
    });
  }

  cancelReplace(say = true) {
    if (!this.pending) return;
    this.clearPreview();
    if (say) this.feedback.info('WORD_EDITOR_VOICE_REPLACE_CANCELLED');
  }

  /** Forgets the chip and any open question, as when dictation stops. */
  forget() {
    this.clearPreview();
    this.chip.set(null);
  }

  private clearPreview() {
    this.pending = null;
    if (this.chip()?.ask) this.chip.set(null);
    this.session.view?.highlight([], PREVIEW_CLASS);
  }

  /** «اقرأ البند الثالث» reads clause 3; «اقرأ البند» alone the clause at the caret. */
  private readClause(name: string, lang: DictationLang) {
    if (!name.trim()) return this.reader.readClause();
    const n = spokenIndex(name, lang);
    if (!n) return this.feedback.info('WORD_EDITOR_VOICE_NO_CLAUSE', { n: name });
    this.reader.readClause(n);
  }

  // ---- moving ----

  private body(): Editor | null {
    const { editor, view } = this.session;
    if (!editor || !view) return null;
    if (editor.story) view.exitStory();
    return editor;
  }

  private goTo(p: Paragraph) {
    this.session.view?.revealAtTop(p);
  }

  private goToPage(n: number | null) {
    const e = this.body();
    const view = this.session.view;
    if (!e || !view) return;
    const max = view.pageCount;
    if (!n || n > max) return this.feedback.info('WORD_EDITOR_VOICE_NO_PAGE', { n: n ?? '', max });
    const first = e.paragraphs().find(p => view.pageOf(p) === n);
    if (first) view.reveal(first, 0, 0);
    view.scrollToPage(n);
  }

  private stepClause(dir: StepDirection) {
    const e = this.body();
    if (!e) return;
    const starts = clauseStarts(e);
    if (!starts.length) return this.feedback.info('WORD_EDITOR_VOICE_NO_CLAUSES');
    const ranks = new Map(e.paragraphs().map((p, i) => [p, i]));
    const rank = (p: Paragraph) => ranks.get(p) ?? -1;
    const here = rank(e.currentPara());
    let target: Paragraph | undefined;
    if (dir === StepDirection.Forward) target = starts.find(p => rank(p) > here);
    else {
      const current = clauseAt(e, e.currentPara().id);
      target = current ? [...starts].reverse().find(p => rank(p) < rank(current)) : undefined;
    }
    if (!target)
      return this.feedback.info(
        dir === StepDirection.Forward
          ? 'WORD_EDITOR_VOICE_LAST_CLAUSE'
          : 'WORD_EDITOR_VOICE_FIRST_CLAUSE'
      );
    this.goTo(target);
  }

  private docEdge(end: boolean) {
    const e = this.body();
    if (!e) return;
    const list = e.paragraphs();
    const p = end ? list[list.length - 1] : list[0];
    if (end) this.session.view?.reveal(p, paragraphLength(p), paragraphLength(p));
    else this.goTo(p);
  }

  private nextTable() {
    const e = this.body();
    if (!e) return;
    const ranks = new Map(e.paragraphs().map((p, i) => [p, i]));
    const here = ranks.get(e.currentPara()) ?? -1;
    const tables = tableStarts(e);
    if (!tables.length) return this.feedback.info('WORD_EDITOR_VOICE_NO_TABLES');
    const next = tables.find(p => (ranks.get(p) ?? -1) > here);
    if (!next) return this.feedback.info('WORD_EDITOR_VOICE_LAST_TABLE');
    this.goTo(next);
  }

  // ---- variables ----

  /** The document's placeholders with every name they are said by: the key, the business label, both languages' spoken names. */
  private fillChoices(): FillChoice[] {
    const e = this.session.editor;
    if (!e) return [];
    const labels = new Map(
      businessPlaceholders(this.i18n.t.bind(this.i18n)).flatMap(g =>
        g.items.map(i => [i.value, i.label] as const)
      )
    );
    return e.outline().values.map(f => ({
      key: f.key,
      names: [
        f.key,
        ...(labels.has(f.key) ? [labels.get(f.key)!] : []),
        ...spokenPlaceholderNames(f.key),
      ],
    }));
  }

  /** Fills every occurrence of the placeholder, as the Placeholders panel's Fill does, and keeps the value in the panel. */
  private fill(key: string, value: string) {
    const e = this.session.editor;
    if (!e || !key || !value || this.session.refuseReadOnly() || this.session.untracked()) return;
    let n = 0;
    this.session.run(ed => (n = ed.fill({ [key]: value })));
    if (!n) return;
    this.session.placeholderValues.update(m => ({ ...m, [key]: value }));
    this.sound.play(Cue.Tick);
    this.chip.set({
      key: 'WORD_EDITOR_VOICE_FILLED',
      params: { name: this.labelOf(key), value, n },
      undoAt: e.changes,
    });
  }

  private labelOf(key: string): string {
    const item = businessPlaceholders(this.i18n.t.bind(this.i18n))
      .flatMap(g => g.items)
      .find(i => i.value === key);
    return item?.label ?? key;
  }

  // ---- comments ----

  /** A comment on the selection, or on the caret's paragraph; the caret stays where it was. */
  private addComment(text: string) {
    const e = this.session.editor;
    if (!e || !text.trim()) return;
    if (!this.session.canComment()) return this.feedback.info('WORD_EDITOR_MSG_COMMENT_VIEW_MODE');
    if (e.story) return this.feedback.info('WORD_EDITOR_MSG_COMMENT_BODY_ONLY');
    const keep = { anchor: { ...e.sel.anchor }, focus: { ...e.sel.focus } };
    const p = e.currentPara();
    if (e.collapsed && paragraphText(p).trim())
      e.setSelection({ pid: p.id, off: 0 }, { pid: p.id, off: paragraphLength(p) });
    e.author = this.session.author();
    const id = e.addComment(text.trim());
    e.setSelection(keep.anchor, keep.focus);
    this.session.activeComment.set(id);
    this.sound.play(Cue.Pop);
    this.chip.set({
      key: 'WORD_EDITOR_VOICE_COMMENTED',
      params: { text: text.trim() },
      undoAt: e.changes,
    });
  }

  // ---- review ----

  /** Accepts or rejects the tracked change at the caret, or else the next one, then moves to the next. */
  private resolveHere(accept: boolean) {
    const e = this.session.editor;
    if (!e) return;
    if (!this.session.canResolve()) return this.feedback.info('WORD_EDITOR_MSG_RESOLVE_MODES');
    const list = e.revisions().filter(r => r.para);
    if (!list.length) return this.feedback.info('WORD_EDITOR_MSG_NO_CHANGES');
    const at = e.sel.focus;
    const pos = (r: (typeof list)[number], off: number) => ({ pid: r.para!.id, off });
    const here =
      list.find(r => e.compare(pos(r, r.start), at) <= 0 && e.compare(at, pos(r, r.end)) <= 0) ??
      list.find(r => e.compare(pos(r, r.start), at) > 0) ??
      list[0];
    this.review.resolve(here, accept);
    this.session.syncDocument();
    if (e.revisions().some(r => r.para)) this.review.stepChange(StepDirection.Forward);
  }

  // ---- find and replace ----

  private find(term: string) {
    if (!term.trim()) return;
    this.session.findQuery.set(term.trim());
    this.session.openSide(SidePanel.Find);
  }

  /** Marks every match and asks before replacing them all. */
  private previewReplace(spoken: string, lang: DictationLang) {
    const e = this.session.editor;
    if (!e) return;
    const parts = splitReplace(spoken, lang);
    if (!parts) return this.feedback.info('WORD_EDITOR_VOICE_REPLACE_HOW');
    if (this.session.refuseReadOnly()) return;
    const hits = e.findAll(parts.find, FIND_OPTIONS);
    if (!hits.length)
      return this.feedback.info('WORD_EDITOR_VOICE_NOT_FOUND', { text: parts.find });
    this.pending = parts;
    this.session.view?.highlight(
      hits.map(h => ({
        from: { pid: h.para.id, off: h.start },
        to: { pid: h.para.id, off: h.end },
      })),
      PREVIEW_CLASS
    );
    this.chip.set({
      key: 'WORD_EDITOR_VOICE_REPLACE_ASK',
      params: { n: hits.length, find: parts.find, write: parts.write },
      ask: true,
    });
  }
}
