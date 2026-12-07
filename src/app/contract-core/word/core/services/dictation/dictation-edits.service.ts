import { inject, Injectable, signal } from '@angular/core';
import { DictationLang, DictationPiece, joinPhrase } from '../../../engine/dictation-text';
import type { Editor } from '../../../engine/editor';
import { paragraphLength, paragraphText, Pos } from '../../../engine/model';
import { spokenNumbers } from '../../../engine/spoken-numbers';
import {
  hijriText,
  PlaceholderChoice,
  placeholderKeyFor,
  VoiceAction,
  VoiceCommand,
} from '../../../engine/voice-commands';
import { businessPlaceholders } from '../../../features/editor/editor.options';
import { ListKind, PageAction, TODAY } from '../../enums/editor-action.enum';
import { EditorCommandsService } from '../editor-commands/editor-commands.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { I18nService } from '../i18n/i18n.service';
import { VoiceActionsService } from './voice-actions.service';
import type { DictatedPhrase } from './models/dictation-edits.model';
import { RunFlag } from '../../enums/run-flag.enum';

/** Whether the selection start has the format, reading the complex-script flag in right-to-left text as the toolbar does. */
function hasFlag(e: Editor, flag: RunFlag): boolean {
  const s = e.currentStyle();
  if (flag === RunFlag.Bold) return s.rtl ? s.boldCs : s.bold;
  if (flag === RunFlag.Italic) return s.rtl ? s.italicCs : s.italic;
  return !!s.underline;
}

function setFlag(e: Editor, flag: RunFlag, on: boolean) {
  if (flag === RunFlag.Bold) e.toggleRun(['b', 'bCs'], !on);
  else if (flag === RunFlag.Italic) e.toggleRun(['i', 'iCs'], !on);
  else e.toggleUnderline(!on);
}

/**
 * What dictation does to the document: finished phrases typed at the caret, and the spoken
 * editing and insert commands. Each phrase and each command is one undo step.
 */
@Injectable()
export class DictationEditsService {
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly feedback = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  private readonly voice = inject(VoiceActionsService);

  /** The last phrase as typed, shown in the dictation banner with its Undo button. */
  readonly lastPhrase = signal<string | null>(null);
  private phrase: DictatedPhrase | null = null;
  /** Formats put on the last phrase that the next phrase, typed right after it, must not take on. */
  private carryOff: { flag: RunFlag; on: boolean }[] = [];

  private readonly actions: Partial<Record<VoiceAction, (c: VoiceCommand) => void>> = {
    deleteWord: () => this.change(e => e.backspace(true)),
    deleteThat: () => this.deleteThat(),
    undo: () => this.commands.undo(),
    redo: () => this.commands.redo(),
    selectParagraph: () => this.selectParagraph(),
    bold: () => this.toggle(RunFlag.Bold),
    italic: () => this.toggle(RunFlag.Italic),
    underline: () => this.toggle(RunFlag.Underline),
    heading1: () => this.commands.setStyle('Heading1'),
    heading2: () => this.commands.setStyle('Heading2'),
    normal: () => this.commands.setStyle('Normal'),
    bullets: () => this.commands.list(ListKind.Bullet),
    numbers: () => this.commands.list(ListKind.Number),
    today: () => this.commands.insertSymbol(TODAY),
    hijri: () => this.session.run(e => e.insertText(hijriText(this.session.fmt().rtl), '')),
    table: () => this.commands.insertTableOf(2, 2),
    pageBreak: () => this.commands.pageAction(PageAction.Break),
    variable: c => this.insertVariable(c.name ?? ''),
  };

  /** Types finished pieces at the caret, replacing a selection, as one undo step; spoken numbers become digits. */
  write(pieces: DictationPiece[], lang: DictationLang) {
    const e = this.session.editor;
    if (!e || !pieces.length) return;
    const span: { from?: Pos; cut?: Pos; words: string[] } = { words: [] };
    const carry = this.carriedFormat(e);
    this.session.run(ed =>
      ed.group(() => {
        if (!ed.collapsed) ed.deleteSelection();
        for (const c of carry) setFlag(ed, c.flag, c.on);
        for (const piece of pieces) this.writePiece(ed, piece, lang, span);
      })
    );
    if (!span.from || !span.cut) return;
    this.phrase = {
      editor: e,
      from: span.from,
      cut: span.cut,
      to: { ...e.sel.focus },
      typed: e.changes,
      stamp: e.changes,
    };
    this.lastPhrase.set(span.words.join(' ') || null);
  }

  private writePiece(
    ed: Editor,
    piece: DictationPiece,
    lang: DictationLang,
    span: { from?: Pos; cut?: Pos; words: string[] }
  ) {
    const start = { ...ed.sel.focus };
    span.cut ??= start;
    if ('command' in piece) {
      span.from ??= start;
      if (piece.command === 'paragraph') ed.enter();
      else if (piece.command === 'line') ed.lineBreak();
      return;
    }
    const before = paragraphText(ed.para(start.pid)).slice(0, start.off);
    const text = joinPhrase(before, spokenNumbers(piece.text, lang), lang);
    span.from ??= { pid: start.pid, off: start.off + (text.length - text.trimStart().length) };
    span.words.push(text.trim());
    ed.insertText(text, '');
  }

  /** Runs a spoken command; reading, moving, filling, comments, review and find go to the voice actions. */
  run(command: VoiceCommand, lang: DictationLang) {
    if (command.action === 'stop') return;
    const own = this.actions[command.action];
    if (own) own(command);
    else this.voice.run(command, lang);
  }

  /** The banner's Undo: takes the last phrase out again, or says it is gone when the text changed since. */
  undoPhrase() {
    const p = this.livePhrase();
    this.lastPhrase.set(null);
    if (!p) {
      this.phrase = null;
      return this.feedback.info('WORD_EDITOR_DICTATE_PHRASE_GONE');
    }
    if (p.editor.changes === p.typed) this.commands.undo();
    else this.deleteThat();
    this.phrase = null;
  }

  /** Forgets the last phrase, as when dictation stops. */
  forget() {
    this.phrase = null;
    this.carryOff = [];
    this.lastPhrase.set(null);
  }

  /** Typing on at the end of a phrase just formatted, the next words go back to the format before it. */
  private carriedFormat(e: Editor): { flag: RunFlag; on: boolean }[] {
    const p = this.livePhrase();
    const carry = this.carryOff;
    this.carryOff = [];
    const atEnd =
      !!p && e.collapsed && e.sel.focus.pid === p.to.pid && e.sel.focus.off === p.to.off;
    return atEnd ? carry : [];
  }

  private livePhrase(): DictatedPhrase | null {
    const p = this.phrase;
    const e = this.session.editor;
    if (!p || p.editor !== e || e.changes !== p.stamp) return null;
    if (!e.para(p.from.pid) || !e.para(p.to.pid)) return null;
    return p;
  }

  private change(edit: (e: Editor) => void) {
    this.session.run(e => e.group(() => edit(e)));
  }

  private deleteThat() {
    const p = this.livePhrase();
    const e = this.session.editor;
    if (!e) return;
    if (!p && e.collapsed) return this.feedback.info('WORD_EDITOR_DICTATE_NOTHING_TO_DELETE');
    this.change(ed => {
      if (p) ed.setSelection(p.cut, p.to);
      ed.deleteSelection();
    });
    this.forget();
  }

  private selectParagraph() {
    const { editor, view } = this.session;
    if (!editor || !view) return;
    const para = editor.currentPara();
    view.reveal(para, 0, paragraphLength(para));
  }

  /**
   * Bold, italic or underline on the selection, or else on the last phrase. After a phrase the
   * caret goes back to its end and what is dictated next is not in the new format, as in Word.
   */
  private toggle(flag: RunFlag) {
    const e = this.session.editor;
    if (!e) return;
    const p = e.collapsed ? this.livePhrase() : null;
    this.session.run(ed => {
      if (p) ed.setSelection(p.from, p.to);
      const on = hasFlag(ed, flag);
      setFlag(ed, flag, !on);
      if (!p) return;
      ed.setSelection(p.to);
      this.carryOff.push({ flag, on });
    });
    if (p) p.stamp = e.changes;
  }

  private insertVariable(name: string) {
    const key = placeholderKeyFor(name, this.knownPlaceholders());
    if (!key) return this.feedback.info('WORD_EDITOR_DICTATE_ERR_VARIABLE', { name });
    this.commands.addPlaceholder(key);
  }

  private knownPlaceholders(): PlaceholderChoice[] {
    const business = businessPlaceholders(this.i18n.t.bind(this.i18n)).flatMap(g =>
      g.items.map(i => ({ key: i.value, label: i.label }))
    );
    const inDocument = this.session.template().values.map(f => ({ key: f.key, label: f.key }));
    return [...business, ...inDocument];
  }
}
