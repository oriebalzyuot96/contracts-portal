import {
  DestroyRef,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
  untracked,
} from '@angular/core';
import { Paragraph, paragraphText } from '../../../engine/model';
import {
  chunkOffsets,
  pickVoice,
  READ_RATES,
  readingLang,
  ReadRate,
  speechChunks,
  spokenWordLength,
} from '../../../engine/read-aloud-text';
import { clauseAt, clauseParagraphs, findClause } from '../../../engine/voice-targets';
import { StorageKey } from '../../enums/storage-key.enum';
import { EditorEventsService } from '../events/editor-events.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import { StorageService } from '../storage/storage.service';
import { VoiceHelpService } from '../voice-help/voice-help.service';
import type { UtteranceLike, SpeechApi, ReadItem } from './models/read-aloud.model';
import type { ReadPart } from './types/read-aloud.types';
import { ReadTarget } from '../../enums/read-aloud.enum';
import { ReadStatus } from '../../enums/read-aloud.enum';
import { READING_CLASS, READING_WORD_CLASS } from './constants/read-aloud.constants';

/** The browser's speech synthesis, or null where there is none. */
export const SPEECH_API = new InjectionToken<SpeechApi | null>('read aloud speech', {
  providedIn: 'root',
  factory: () => {
    const w = globalThis as unknown as {
      speechSynthesis?: SpeechSynthesis;
      SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance;
    };
    const synth = w.speechSynthesis;
    const Utterance = w.SpeechSynthesisUtterance;
    if (!synth || !Utterance) return null;
    return {
      speak: u => synth.speak(u as unknown as SpeechSynthesisUtterance),
      cancel: () => synth.cancel(),
      pause: () => synth.pause(),
      resume: () => synth.resume(),
      getVoices: () => synth.getVoices(),
      utterance: text => new Utterance(text) as unknown as UtteranceLike,
    };
  },
});
/** Errors the synthesizer reports when it was cancelled on purpose. */
const ROUTINE_ERRORS = new Set(['interrupted', 'canceled']);
/** The editor handles Enter, Backspace and Delete on keydown without an input event, so both are watched. */
const TYPING_EVENTS = ['beforeinput', 'keydown'] as const;
const EDIT_KEYS = new Set(['Enter', 'Backspace', 'Delete']);
const NOT_TEXT = new Set(['checkbox', 'radio', 'button', 'range']);
/** Keys on the reading controls themselves (Space or Enter on a button) do not count as typing. */
const isTextTarget = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement ||
  (t instanceof HTMLInputElement && !NOT_TEXT.has(t.type)) ||
  (t instanceof HTMLElement && t.isContentEditable);
const isTypingKey = (e: KeyboardEvent) =>
  !e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || EDIT_KEYS.has(e.key));

/**
 * Word's Read Aloud: the selection, or the document from the caret's paragraph on, spoken by the
 * browser's own voices, an Arabic or English one per paragraph by its script. The paragraph being
 * read is highlighted; typing or closing the document stops reading.
 */
@Injectable()
export class ReadAloudService {
  private readonly session = inject(EditorSessionService);
  private readonly feedback = inject(FeedbackService);
  private readonly storage = inject(StorageService);
  private readonly i18n = inject(I18nService);
  private readonly speech = inject(SPEECH_API);
  private readonly voiceHelp = inject(VoiceHelpService);

  readonly supported = !!this.speech;
  readonly status = signal<ReadStatus>(ReadStatus.Idle);
  readonly rate = signal<ReadRate>(this.readRate());

  private queue: ReadItem[] = [];
  private index = 0;
  private chunk = 0;
  /** Bumped on every cancel, so a cancelled utterance's late end or error event is ignored. */
  private generation = 0;
  private readonly events = inject(EditorEventsService, { optional: true });
  private readonly onTyping = (e: Event) => {
    if (isTextTarget(e.target) && (!(e instanceof KeyboardEvent) || isTypingKey(e))) this.stop();
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
    effect(() => this.events?.readAloudChanged(this.status()));
    effect(() => {
      if (!this.session.ready()) untracked(() => this.stop());
    });
  }

  toggle(): boolean {
    if (this.status() === 'idle') this.start();
    else this.stop();
    return true;
  }

  /** Reads the selection, or on from the caret's paragraph. */
  start() {
    if (!this.speech || !this.session.editor) return;
    this.play(this.readingQueue());
  }

  /** The Read Aloud menu and the voice commands: one part of the document. */
  read(target: ReadTarget) {
    if (target === 'selection') this.readSelection();
    else if (target === 'page') this.readPage();
    else if (target === 'clause') this.readClause();
    else if (target === 'comments') this.readComments();
    else this.readComment();
  }

  readSelection() {
    const e = this.session.editor;
    if (!e) return;
    if (e.collapsed) return this.feedback.info('WORD_EDITOR_READ_NO_SELECTION');
    this.start();
  }

  /** The page the caret is on. */
  readPage() {
    const { editor, view } = this.session;
    if (!editor || !view) return;
    const page = view.pageOf(editor.currentPara());
    this.readParagraphs(editor.paragraphs().filter(p => view.pageOf(p) === page));
  }

  /** Clause n by its numbering or heading, or the clause the caret is in. */
  readClause(n?: number | null) {
    const e = this.session.editor;
    if (!e) return;
    const start = n ? findClause(e, n) : clauseAt(e, e.currentPara().id);
    if (!start)
      return this.feedback.info(
        n ? 'WORD_EDITOR_VOICE_NO_CLAUSE' : 'WORD_EDITOR_VOICE_NO_CLAUSES',
        { n: n ?? 0 }
      );
    this.readParagraphs(clauseParagraphs(e, start));
  }

  /** Every open comment in document order, with its author and replies. */
  readComments() {
    const list = this.session.comments().filter(c => !c.done);
    if (!list.length) return this.feedback.info('WORD_EDITOR_READ_NO_COMMENTS');
    this.readParts(
      list
        .flatMap(c => [c, ...c.replies])
        .map(c => ({
          text: this.i18n.t('WORD_EDITOR_READ_COMMENT_BY', { author: c.author, text: c.text }),
        }))
    );
  }

  /** The comment on the text at the caret, or the one selected in the margin. */
  readComment() {
    const e = this.session.editor;
    if (!e) return;
    const at = e.sel.focus;
    const span = e.commentSpans().find(s => e.compare(s.from, at) <= 0 && e.compare(at, s.to) <= 0);
    const id = span?.id ?? this.session.activeComment();
    const c = this.session.comments().find(x => x.id === id);
    if (!c) return this.feedback.info('WORD_EDITOR_READ_NO_COMMENT');
    this.readParts(
      [c, ...c.replies].map(x => ({
        text: this.i18n.t('WORD_EDITOR_READ_COMMENT_BY', { author: x.author, text: x.text }),
      }))
    );
  }

  readParagraphs(list: Paragraph[]) {
    this.readParts(list.map(p => ({ pid: p.id, from: 0, to: paragraphText(p).length })));
  }

  /** Reads the parts in order, each highlighted on the page while it is read; blank parts are skipped. */
  readParts(parts: ReadPart[]) {
    if (!this.speech || !this.session.editor) return;
    const e = this.session.editor;
    const items: ReadItem[] = [];
    for (const part of parts) {
      if ('text' in part) {
        if (part.text.trim()) items.push(this.item(null, 0, part.text, false));
        continue;
      }
      const p = e.para(part.pid);
      if (!p) continue;
      const text = paragraphText(p).slice(part.from, part.to);
      if (text.trim())
        items.push(this.item(p.id, part.from, text, !!e.doc.styles.para(p.pPr).bidi));
    }
    this.play(items);
  }

  pause() {
    if (this.status() !== 'playing') return;
    this.speech?.pause();
    this.status.set(ReadStatus.Paused);
  }

  resume() {
    if (this.status() !== 'paused') return;
    this.speech?.resume();
    this.status.set(ReadStatus.Playing);
  }

  stop() {
    for (const type of TYPING_EVENTS)
      globalThis.document?.removeEventListener(type, this.onTyping, true);
    if (this.status() === 'idle') return;
    this.generation++;
    this.speech?.cancel();
    this.queue = [];
    this.status.set(ReadStatus.Idle);
    this.session.view?.highlight([], READING_WORD_CLASS);
    this.session.view?.highlight([], READING_CLASS);
  }

  /** A new speed applies at once: the piece being read starts again at that speed. */
  setRate(rate: ReadRate) {
    this.rate.set(rate);
    this.storage.writeText(StorageKey.ReadAloudRate, String(rate));
    if (this.status() === 'idle') return;
    this.generation++;
    this.speech?.cancel();
    this.status.set(ReadStatus.Playing);
    this.speakCurrent();
  }

  private play(items: ReadItem[]) {
    this.stop();
    this.queue = items;
    if (!this.queue.length) return this.feedback.info('WORD_EDITOR_READ_NOTHING');
    if (!this.voiceHelp.enabled()) return this.begin(items);
    const verdict = this.voiceHelp.check(items, () => this.begin(items));
    if (typeof verdict === 'boolean') {
      if (verdict) this.begin(items);
      return;
    }
    void verdict.then(ready => ready && this.begin(items));
  }

  private begin(items: ReadItem[]) {
    if (this.queue !== items || this.status() !== ReadStatus.Idle) return;
    this.index = 0;
    this.chunk = 0;
    this.status.set(ReadStatus.Playing);
    for (const type of TYPING_EVENTS)
      globalThis.document?.addEventListener(type, this.onTyping, { capture: true, passive: true });
    this.speakCurrent();
  }

  private item(pid: number | null, from: number, text: string, rtl: boolean): ReadItem {
    const chunks = speechChunks(text);
    return {
      pid,
      from,
      to: from + text.length,
      lang: readingLang(text, rtl),
      chunks,
      offsets: chunkOffsets(text, chunks),
    };
  }

  private readRate(): ReadRate {
    const saved = Number(this.storage.readText(StorageKey.ReadAloudRate));
    return READ_RATES.find(r => r === saved) ?? 1;
  }

  /** The selected text, or every paragraph from the caret's one to the end; blank paragraphs are skipped. */
  private readingQueue(): ReadItem[] {
    const e = this.session.editor!;
    const list = e.paragraphs();
    const [a, b] = e.ordered();
    const selected = !e.collapsed;
    const first = list.findIndex(p => p.id === a.pid);
    const last = selected ? list.findIndex(p => p.id === b.pid) : list.length - 1;
    const items: ReadItem[] = [];
    for (let i = Math.max(0, first); i <= last; i++) {
      const p = list[i];
      const text = paragraphText(p);
      const from = selected && p.id === a.pid ? a.off : 0;
      const to = selected && p.id === b.pid ? b.off : text.length;
      const part = text.slice(from, to);
      if (!part.trim()) continue;
      items.push(this.item(p.id, from, part, !!e.doc.styles.para(p.pPr).bidi));
    }
    return items;
  }

  /**
   * Speaks the current chunk. Its paragraph is highlighted throughout; where the voice reports
   * word boundaries the word being spoken is marked on top, so voices that report none (several
   * Arabic ones) still show the paragraph.
   */
  private speakCurrent() {
    const speech = this.speech;
    const item = this.queue[this.index];
    if (!speech || !item) return this.stop();
    const view = this.session.view;
    view?.highlight([], READING_WORD_CLASS);
    const pid = item.pid;
    view?.highlight(
      pid === null ? [] : [{ from: { pid, off: item.from }, to: { pid, off: item.to } }],
      READING_CLASS
    );
    const text = item.chunks[this.chunk];
    const base = item.from + item.offsets[this.chunk];
    const u = speech.utterance(text);
    u.lang = item.lang;
    u.rate = this.rate();
    u.voice = pickVoice(speech.getVoices(), item.lang);
    const mine = this.generation;
    u.onend = () => {
      if (mine === this.generation) this.advance();
    };
    u.onerror = e => {
      if (mine !== this.generation || ROUTINE_ERRORS.has(e.error)) return;
      this.stop();
      this.feedback.info('WORD_EDITOR_READ_ERROR');
    };
    u.onboundary = e => {
      if (mine !== this.generation || pid === null || (e.name && e.name !== 'word')) return;
      const length = e.charLength || spokenWordLength(text, e.charIndex);
      if (!length) return;
      const off = base + e.charIndex;
      this.session.view?.highlight(
        [{ from: { pid, off }, to: { pid, off: off + length } }],
        READING_WORD_CLASS
      );
    };
    speech.speak(u);
  }

  private advance() {
    this.chunk++;
    if (this.chunk >= this.queue[this.index].chunks.length) {
      this.index++;
      this.chunk = 0;
    }
    this.speakCurrent();
  }
}
