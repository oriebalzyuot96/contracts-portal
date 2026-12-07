import { inject, Injectable } from '@angular/core';
import { FIND_PREFILL_MAX } from '../../constants/find.constants';
import { NoteKind } from '../../enums/editor-action.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { CommandRegistryService } from '../command-registry/command-registry.service';
import { CommentLayoutService } from '../comment-layout/comment-layout.service';
import { ContractToolsService } from '../contract-tools/contract-tools.service';
import { DictationService } from '../dictation/dictation.service';
import { EditorCommandsService } from '../editor-commands/editor-commands.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FileActionsService } from '../file-actions/file-actions.service';
import { ReadAloudService } from '../read-aloud/read-aloud.service';
import { SectionMoveService } from '../section-move/section-move.service';
import { TypingAssistService } from '../typing-assist/typing-assist.service';
import { ShortcutHost } from './models/shell-shortcuts.model';

/** Ctrl+Alt+1, 2 and 3 apply the built-in headings, as in Word. */
const HEADING_KEYS: Record<string, string> = {
  Digit1: 'Heading1',
  Digit2: 'Heading2',
  Digit3: 'Heading3',
};

/**
 * Ctrl+/ (⌘/ on a Mac), by character or by physical key so an Arabic layout works. AltGr arrives
 * as Ctrl+Alt, and on layouts where AltGr types "/" that key must stay a slash.
 */
function isShortcutsKey(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '/' || e.code === 'Slash');
}

/** The keys the editor shell takes before the engine does. */
@Injectable()
export class ShellShortcutsService {
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly comments = inject(CommentLayoutService);
  private readonly typing = inject(TypingAssistService);
  private readonly tools = inject(ContractToolsService);
  private readonly registry = inject(CommandRegistryService);
  private readonly sections = inject(SectionMoveService);
  private readonly dictation = inject(DictationService);
  private readonly reader = inject(ReadAloudService);
  private readonly files = inject(FileActionsService);

  /** Keys the app takes before the editor: Ctrl+Alt+M comment, Escape stops the painter, F7 spelling, Ctrl+/ shortcuts, Alt+Q command palette. */
  /**
   * A key pressed anywhere on the page: a shortcut when it was meant for this editor (inside
   * `root` or on the page body) and not typed in a field. The engine's own hidden input is not a
   * field, and Ctrl+/ types nothing, so it opens the shortcuts from a panel's search box too.
   */
  handleDocKey(e: KeyboardEvent, root: HTMLElement, host: ShortcutHost): void {
    if (e.defaultPrevented || !this.session.ready()) return;
    const t = e.target;
    if (t instanceof Node && t !== document.body && !root.contains(t)) return;
    if (
      t instanceof HTMLElement &&
      t.closest('input, textarea') &&
      !t.classList.contains('dx-input') &&
      !isShortcutsKey(e)
    )
      return;
    if (this.handle(e, host)) e.preventDefault();
  }

  handle(e: KeyboardEvent, host: ShortcutHost): boolean {
    if (this.typing.key(e) || this.tools.bilingualEnter(e)) return true;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.altKey && (e.code === 'KeyM' || e.key.toLowerCase() === 'm')) {
      this.comments.start();
      return true;
    }
    if (e.key === 'Escape' && host.countOpen()) {
      host.closeCount();
      return true;
    }
    if (e.key === 'Escape' && this.session.view?.painter) {
      host.stopFieldPainter();
      return true;
    }
    if (e.key === 'Escape' && this.session.painter()) {
      this.session.painter.set(null);
      return true;
    }
    if (e.key === 'Escape' && this.session.focusing() && !this.session.reading()) {
      this.session.toggleFocus(false);
      return true;
    }
    if (isShortcutsKey(e)) {
      this.session.toggleSide(SidePanel.Shortcuts);
      return true;
    }
    if (e.altKey && !mod && !e.shiftKey && e.code === 'KeyQ') {
      this.registry.paletteOpen.set(true);
      return true;
    }
    if (
      e.altKey &&
      e.shiftKey &&
      !mod &&
      (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
      this.session.canEdit()
    ) {
      return this.sections.moveAtCaret(e.key === 'ArrowUp' ? -1 : 1, true);
    }
    if (e.key === 'F6' && !e.altKey && !e.metaKey) return host.cycleRegion(e.shiftKey);
    if (e.key === 'F7') return this.session.spellKey();
    if (e.altKey && !mod && !e.shiftKey && e.code === 'Backquote') return this.dictation.toggle();
    if (e.altKey && !mod && e.shiftKey && e.code === 'Backquote' && this.dictation.listening()) {
      this.dictation.switchTo(this.dictation.lang() === 'ar-SA' ? 'en-US' : 'ar-SA');
      return true;
    }
    if (mod && e.altKey && !e.shiftKey && e.code === 'Space' && this.reader.supported)
      return this.reader.toggle();
    if (e.key === 'F9' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey)
      return this.commands.updateFields();
    if (mod && !e.altKey && !e.shiftKey && e.code === 'KeyG') return this.session.requestGoToPage();
    if (mod && !e.altKey && !e.shiftKey && (e.code === 'KeyF' || e.code === 'KeyH'))
      return this.openFind();
    return this.wordKey(e, host);
  }

  /** Opens Find with the selected text as the query, when it is a short single line. */
  private openFind(): boolean {
    const picked = this.session.editor?.selectedText?.() ?? '';
    if (picked.trim() && picked.length <= FIND_PREFILL_MAX && !/[\r\n]/.test(picked))
      this.session.findQuery.set(picked);
    this.session.findFocus.update(n => n + 1);
    return this.session.openSide(SidePanel.Find);
  }

  /**
   * More of Word's keys: Ctrl+S save (where this editor saves), Ctrl+K link, Ctrl+Shift+E track
   * changes, Ctrl+Alt+1/2/3 headings, Ctrl+Shift+N Normal, Ctrl+Alt+F footnote, Ctrl+Alt+D endnote.
   * Matched by physical key, so they work on an Arabic keyboard.
   */
  private wordKey(e: KeyboardEvent, host: ShortcutHost): boolean {
    if (!(e.ctrlKey || e.metaKey)) return false;
    const { code, altKey: alt, shiftKey: shift } = e;
    if (code === 'KeyS' && !alt && !shift) {
      if (!host.canSave()) return host.requestSave?.() ?? false;
      void this.files.save();
      return true;
    }
    if (!this.session.canEdit()) return false;
    if (code === 'KeyK' && !alt && !shift) {
      this.session.linkOpen.set(true);
      return true;
    }
    if (code === 'KeyE' && shift && !alt) {
      this.commands.toggleTracking();
      return true;
    }
    if (code === 'KeyD' && !shift && !alt && this.session.features.characterDialog()) {
      this.commands.openCharacter();
      return true;
    }
    if (shift && !alt && (code === 'Space' || code === 'Minus')) {
      this.commands.insertSpecialChar(code === 'Space' ? ' ' : '‑');
      return true;
    }
    if (code === 'KeyV' && alt && !shift) {
      this.commands.openPasteSpecial();
      return true;
    }
    if (code === 'KeyN' && shift && !alt) {
      this.commands.setStyle('Normal');
      return true;
    }
    const heading = alt && !shift ? HEADING_KEYS[code] : undefined;
    if (heading) {
      this.commands.setStyle(heading);
      return true;
    }
    if (alt && !shift && (code === 'KeyF' || code === 'KeyD')) {
      this.commands.note(code === 'KeyF' ? NoteKind.Footnote : NoteKind.Endnote);
      return true;
    }
    return false;
  }
}
