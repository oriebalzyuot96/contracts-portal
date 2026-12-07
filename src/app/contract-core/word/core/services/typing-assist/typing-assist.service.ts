import { inject, Injectable, signal } from '@angular/core';
import {
  Completion,
  CompletionIndex,
  documentWords,
  normalizeArabic,
} from '../../../engine/completion';
import { FixedCompletions } from './fixed-completions';
import { strongDirection } from '../../../engine/direction';
import { paragraphText } from '../../../engine/model';
import { placeholderText } from '../../../engine/placeholders';
import { keyFor, suggest, Suggestion } from '../../../engine/suggestions';
import { clauseNumber } from '../../../engine/template-check';
import { EditorMode } from '../../enums/editor-mode.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { TocAction } from '../../enums/editor-action.enum';
import { scheduleFrame, ScheduleSlot } from '../../utils/schedule.util';
import { ContractToolsService } from '../contract-tools/contract-tools.service';
import { DictationService } from '../dictation/dictation.service';
import { EditorCommandsService } from '../editor-commands/editor-commands.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { ReferencesService } from '../references/references.service';
import { SpellCheckerService } from '../spell-checker/spell-checker.service';
import { boundedStrings, StorageService } from '../storage/storage.service';
import type { CaretSpot, DocFacts } from './models/typing-assist.model';
import {
  DEFINITIONS_HEADING,
  INDEX_DELAY_MS,
  JOINS_NEXT,
  LIST_SIZE,
  MAX_ACCEPTED,
  POINTS_TO_PX,
  WARM_DELAY_MS,
  WORDS_TEXT_BUDGET,
} from './constants';
import { boldRanges, count, lastStrongDirection, leadingTexts, paragraphFacts, scanFieldCodes } from './utils';
import { TafqeetLang } from '../../../engine/tafqeet.enum';
import { ReferenceDialogMode } from '../../enums/reference-dialog.enum';
import { CompletionSource } from '../../../engine/completion.enum';
import { SuggestionKind } from '../../../engine/suggestions.enum';

/**
 * Typing help that never leaves the browser: ghost-text word completion after the caret, and one
 * smart suggestion chip at a time for what was just typed. Both are off while dictating, in read
 * only modes and during a preview; each can be turned off, and the choice is remembered.
 */
@Injectable()
export class TypingAssistService {
  private readonly session = inject(EditorSessionService);
  private readonly storage = inject(StorageService);
  private readonly spell = inject(SpellCheckerService);
  private readonly dictation = inject(DictationService);
  private readonly tools = inject(ContractToolsService);
  private readonly commands = inject(EditorCommandsService);
  private readonly references = inject(ReferencesService);

  readonly completionOn = signal(this.storage.readText(StorageKey.Completion) !== 'off');
  readonly suggestionsOn = signal(this.storage.readText(StorageKey.Suggestions) !== 'off');
  readonly ghost = signal<{ completion: Completion; at: CaretSpot } | null>(null);
  readonly list = signal<{ items: Completion[]; active: number; at: CaretSpot } | null>(null);
  readonly chip = signal<{ suggestion: Suggestion; pid: number; at: CaretSpot } | null>(null);

  private accepted = this.storage.readJson(
    StorageKey.CompletionWords,
    [],
    boundedStrings(MAX_ACCEPTED, 120)
  );
  private index: CompletionIndex | null = null;
  private indexStamp = '';
  private indexDictionary = false;
  /** The phrases and dictionary index, built once per dictionary and shared by every rebuild. */
  private readonly fixed = new FixedCompletions();
  private indexDoc: object | null = null;
  private facts: DocFacts | null = null;
  private readonly factsSlot = new ScheduleSlot();
  private readonly indexSlot = new ScheduleSlot();
  private readonly warmSlot = new ScheduleSlot();
  private lastChanges = -1;
  private dismissed = new Set<string>();
  private headingsAtToc = new Set<string>();
  private pending = false;

  toggleCompletion() {
    this.completionOn.update(v => !v);
    this.storage.writeText(StorageKey.Completion, this.completionOn() ? 'on' : 'off');
    if (this.completionOn() && this.session.layingOut() === null) void this.spell.load();
    this.clear();
  }

  toggleSuggestions() {
    this.suggestionsOn.update(v => !v);
    this.storage.writeText(StorageKey.Suggestions, this.suggestionsOn() ? 'on' : 'off');
    this.chip.set(null);
  }

  /** Typing help applies now: an editable mode, a collapsed caret, no dictation and no preview. */
  private active(): boolean {
    const { editor, doc } = this.session;
    return (
      !!editor &&
      !!doc &&
      editor.collapsed &&
      this.session.canEdit() &&
      this.session.mode() !== EditorMode.View &&
      !this.dictation.listening() &&
      !doc.previewing &&
      !this.tools.preview()
    );
  }

  clear() {
    this.ghost.set(null);
    this.list.set(null);
    this.chip.set(null);
  }

  /** After a change or a caret move: text just typed gets help on the next frame; a move clears it. */
  refresh() {
    const ed = this.session.editor;
    if (!ed || !this.active()) return this.clear();
    const typed = ed.changes !== this.lastChanges;
    this.lastChanges = ed.changes;
    if (!typed) {
      this.ghost.set(null);
      this.list.set(null);
      this.warm();
      return;
    }
    this.warm();
    if (this.pending) return;
    this.pending = true;
    scheduleFrame(() => {
      this.pending = false;
      this.compute();
    });
  }

  /**
   * Gathers the completion words and the suggestion facts while the caret rests, one task each,
   * so the first typed character finds them built instead of reading the whole document.
   */
  private warm(): void {
    if (this.index && this.facts) return;
    this.warmSlot.after(() => {
      if (!this.active()) return;
      if (!this.index) this.buildIndex();
      this.warmSlot.after(() => {
        if (this.active() && !this.facts) this.buildFacts();
      }, 0);
    }, WARM_DELAY_MS);
  }

  private spot(): CaretSpot | null {
    const view = this.session.view;
    const ed = this.session.editor;
    const box = view?.caretBox();
    if (!box || !ed) return null;
    const pt = { x: box.x, y: box.top + box.height };
    const size = this.session.fmt().size || 11;
    const fontPx = size * POINTS_TO_PX * (this.session.zoomPercent() / 100);
    const before = paragraphText(ed.currentPara()).slice(0, ed.sel.focus.off);
    const dir = lastStrongDirection(before) ?? (this.session.fmt().rtl ? 'rtl' : 'ltr');
    return {
      x: pt.x,
      y: pt.y,
      height: fontPx * 1.2,
      rtl: dir === 'rtl',
      fontPx,
      lineTop: box.top,
      lineHeight: box.height,
      font: box.font,
      joins: JOINS_NEXT.test(before.slice(-1)),
    };
  }

  private before(): string {
    const ed = this.session.editor!;
    return paragraphText(ed.currentPara()).slice(0, ed.sel.focus.off);
  }

  private compute() {
    if (!this.active()) return this.clear();
    const at = this.spot();
    if (!at) return this.clear();
    const before = this.before();
    const word = /[\p{L}\p{M}\p{N}_*/]$/u.test(before);
    if (this.completionOn() && word) {
      const [best] = this.completionIndex().complete(before, 1);
      this.ghost.set(best ? { completion: best, at } : null);
    } else this.ghost.set(null);
    this.list.set(null);
    this.chip.set(this.suggestionsOn() && !this.ghost() ? this.suggestion(at) : null);
  }

  /**
   * The words offered as completions. Gathering them reads the whole document, so after a change
   * the last list keeps serving until typing pauses.
   */
  private completionIndex(): CompletionIndex {
    if (!this.index || this.indexDoc !== this.session.doc) return this.buildIndex();
    if (this.indexStamp !== this.stamp() || this.indexDictionary !== this.spell.loaded)
      this.indexSlot.after(() => this.buildIndex(), INDEX_DELAY_MS);
    return this.index;
  }

  private stamp(): string {
    return `${this.session.editor?.changes}|${this.session.template().values.length}`;
  }

  private buildIndex(): CompletionIndex {
    this.indexSlot.cancel();
    if (!this.spell.loaded && this.session.layingOut() === null) void this.spell.load();
    const doc = this.session.doc;
    const keys = this.session
      .template()
      .values.map(v => placeholderText(v.key, this.session.placeholderSyntax()));
    this.index = new CompletionIndex(
      {
        accepted: this.accepted,
        document: [...keys, ...(doc ? documentWords(leadingTexts(doc.body, WORDS_TEXT_BUDGET)) : [])],
      },
      this.fixed.index(this.spell.vocabulary())
    );
    this.indexStamp = this.stamp();
    this.indexDictionary = this.spell.loaded;
    this.indexDoc = doc;
    return this.index;
  }

  private suggestion(at: CaretSpot): { suggestion: Suggestion; pid: number; at: CaretSpot } | null {
    const ed = this.session.editor!;
    const p = ed.currentPara();
    const text = paragraphText(p);
    const level = ed.headingLevel(p);
    const facts = this.docFacts();
    const inDefinitions = facts.defined ? this.inDefinitions(p.id) : false;
    const s = suggest({
      text,
      caret: ed.sel.focus.off,
      isHeading: level !== null,
      headingNew: level !== null && !this.headingsAtToc.has(normalizeArabic(text.trim())),
      hasToc: facts.toc,
      inDefinitions,
      boldRanges: boldRanges(p),
      indexed: facts.indexed,
      // The gathered text, with this paragraph as it is now.
      occurrences: v =>
        this.countAll(facts, v) - count(facts.texts.get(p.id) ?? '', v) + count(text, v),
      dismissed: this.dismissed,
    });
    return s ? { suggestion: s, pid: p.id, at } : null;
  }

  /**
   * What the suggestions need from the whole document. Gathering it reads every paragraph, so
   * while typing goes on the last facts serve and are gathered again once it pauses.
   */
  private docFacts(): DocFacts {
    const f = this.facts;
    if (!f || f.doc !== this.session.doc) return this.buildFacts();
    if (f.changes !== this.session.editor?.changes)
      this.factsSlot.after(() => {
        if (this.session.editor) this.buildFacts();
      }, INDEX_DELAY_MS);
    return f;
  }

  private buildFacts(): DocFacts {
    this.factsSlot.cancel();
    const ed = this.session.editor!;
    const { texts, defined, definitions } = paragraphFacts(ed);
    const { toc, indexed } = scanFieldCodes(this.session.doc?.body ?? []);
    if (toc && !this.headingsAtToc.size) this.rememberHeadings();
    this.facts = {
      doc: this.session.doc!,
      changes: ed.changes,
      defined,
      toc,
      indexed,
      all: [...texts.values()].join('\n'),
      texts,
      allCounts: new Map(),
      definitions,
    };
    return this.facts;
  }

  private countAll(facts: DocFacts, value: string): number {
    let n = facts.allCounts.get(value);
    if (n === undefined) {
      n = count(facts.all, value);
      facts.allCounts.set(value, n);
    }
    return n;
  }

  private inDefinitions(pid: number): boolean {
    const known = this.facts?.definitions.get(pid);
    if (known !== undefined) return known;
    const ed = this.session.editor!;
    const paras = ed.paragraphs();
    const i = paras.findIndex(x => x.id === pid);
    for (let k = i - 1; k >= 0; k--) {
      const level = ed.headingLevel(paras[k]);
      if (level !== null) return DEFINITIONS_HEADING.test(paragraphText(paras[k]));
    }
    return false;
  }

  private rememberHeadings() {
    const ed = this.session.editor;
    if (!ed) return;
    this.headingsAtToc = new Set(ed.headings().map(h => normalizeArabic(h.text.trim())));
  }

  // ---- keys ----

  /** Takes the keys typing help owns while it shows something; true when one was used. */
  key(e: KeyboardEvent): boolean {
    const mod = e.ctrlKey || e.metaKey;
    // Ctrl+Space is Word's Clear Character Formatting; it opens the list only while a suggestion shows.
    if (mod && !e.altKey && !e.shiftKey && (e.code === 'Space' || e.key === ' ') && this.ghost())
      return this.showList();
    const list = this.list();
    if (list) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const n = list.items.length;
        this.list.set({ ...list, active: (list.active + (e.key === 'ArrowDown' ? 1 : n - 1)) % n });
        return true;
      }
      if (e.key === 'Enter' || e.key === 'Tab') return this.accept(list.items[list.active]);
      if (e.key === 'Escape') {
        this.list.set(null);
        return true;
      }
    }
    const ghost = this.ghost();
    if (ghost && !mod && !e.altKey && !e.shiftKey) {
      const forward = ghost.at.rtl ? 'ArrowLeft' : 'ArrowRight';
      if (e.key === 'Tab' || e.key === forward) return this.accept(ghost.completion);
      if (e.key === 'Escape') {
        this.ghost.set(null);
        return true;
      }
    }
    if (this.chip() && e.key === 'Escape') {
      this.dismissChip();
      return true;
    }
    return false;
  }

  /** Ctrl+Space while a suggestion shows: the five best completions for the word at the caret. */
  showList(): boolean {
    if (!this.active()) return false;
    const at = this.spot();
    const items = at ? this.completionIndex().complete(this.before(), LIST_SIZE) : [];
    this.ghost.set(null);
    this.list.set(items.length && at ? { items, active: 0, at } : null);
    return true;
  }

  accept(c: Completion | undefined): boolean {
    if (!c) return false;
    this.clear();
    this.session.run(e => e.insertText(c.rest));
    this.lastChanges = this.session.editor?.changes ?? -1;
    if (c.source !== CompletionSource.Phrase) this.remember(c.text);
    return true;
  }

  private remember(word: string) {
    const w = word.trim();
    if (!w || w.length > 120) return;
    this.accepted = [w, ...this.accepted.filter(x => x !== w)].slice(0, MAX_ACCEPTED);
    this.storage.writeJson(StorageKey.CompletionWords, this.accepted);
    this.index = null;
  }

  // ---- suggestion chip ----

  dismissChip() {
    const c = this.chip();
    if (c) this.dismissed.add(`${c.suggestion.kind}:${c.suggestion.value}`);
    this.chip.set(null);
    this.session.focus();
  }

  /** Does what the chip offers. */
  applyChip() {
    const c = this.chip();
    const ed = this.session.editor;
    const view = this.session.view;
    if (!c || !ed || !view) return;
    this.chip.set(null);
    this.dismissed.add(`${c.suggestion.kind}:${c.suggestion.value}`);
    const s = c.suggestion;
    const select = () => ed.setSelection({ pid: c.pid, off: s.start }, { pid: c.pid, off: s.end });
    const p = ed.para(c.pid);
    const rtl = strongDirection(paragraphText(p)) === 'rtl';
    switch (s.kind) {
      case SuggestionKind.Tafqeet:
        select();
        this.tools.writeInWords(rtl ? TafqeetLang.Ar : TafqeetLang.En, false);
        break;
      case SuggestionKind.Date:
        this.session.run(e => {
          e.setSelection({ pid: c.pid, off: s.end });
          e.insertText(` (${s.converted})`, '');
        });
        break;
      case SuggestionKind.CrossRef:
        this.crossReference(c.pid, s);
        break;
      case SuggestionKind.Toc:
        this.commands.tocAction(TocAction.Update);
        this.rememberHeadings();
        break;
      case SuggestionKind.IndexEntry:
        select();
        this.references.markEntry({ main: s.value, sub: null }, false);
        break;
      case SuggestionKind.Variable: {
        const key = keyFor(
          s.value,
          this.session.template().values.map(v => v.key)
        );
        this.session.run(e =>
          e.replaceAll(s.value, placeholderText(key, this.session.placeholderSyntax()), {
            matchCase: true,
            wholeWord: true,
          })
        );
        break;
      }
    }
  }

  /** "see clause 5": the words from the keyword on become a cross-reference to clause 5's heading. */
  private crossReference(pid: number, s: Suggestion) {
    const ed = this.session.editor!;
    const view = this.session.view!;
    const heading = ed
      .paragraphs()
      .find(p => ed.headingLevel(p) !== null && clauseNumber(paragraphText(p))?.n === +s.value);
    const text = paragraphText(ed.para(pid)).slice(s.start, s.end);
    const keyword = text.search(/(البند|المادة|الفقرة|clause|article|section)\s+[0-9٠-٩]+$/i);
    if (!heading || keyword < 0) {
      this.session.referenceDialog.set(ReferenceDialogMode.Crossref);
      return;
    }
    this.session.run(e =>
      e.group(() => {
        e.setSelection({ pid, off: s.start + keyword }, { pid, off: s.end });
        e.deleteSelection();
        const name = e.headingBookmark(heading.id);
        e.insertCrossReference(name, 'text', view.pageOf);
      })
    );
  }
}
