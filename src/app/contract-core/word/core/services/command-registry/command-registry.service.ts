import { inject, Injectable, signal } from '@angular/core';
import { TranslateLoader } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import {
  ListKind,
  NoteKind,
  PageAction,
  PagePart,
  TableAction,
  TocAction,
} from '../../enums/editor-action.enum';
import { PdfKind } from '../../enums/pdf-export.enum';
import { SidePanel } from '../../enums/side-panel.enum';
import { CaseMode } from '../../../engine/change-case';
import { SortKind } from '../../../engine/table-sort';
import { StorageKey } from '../../enums/storage-key.enum';
import { ZOOM_FIT } from '../editor-session/constants/editor-session-types.constants';
import { EditorCommandsService } from '../editor-commands/editor-commands.service';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { DictationService } from '../dictation/dictation.service';
import { FileActionsService } from '../file-actions/file-actions.service';
import { I18nService } from '../i18n/i18n.service';
import { boundedStrings, StorageService } from '../storage/storage.service';
import { ClauseLockService } from '../clause-lock/clause-lock.service';
import { ImproveService } from '../improve/improve.service';
import { SectionMoveService } from '../section-move/section-move.service';
import { COMMAND_DEFS } from './constants/command-defs.constants';
import { CommandId } from './enums/command-id.enum';
import { formatKeys, isMacPlatform, keysToEvent } from './command-keys';
import { CommandDef, CommandView, EditorCommand } from './models/command-registry.model';
import { CommandGroup } from './enums/command-group.enum';
import { searchCommands } from './command-search';

const MAX_RECENT = 8;
/** Groups whose commands change the document. */
const EDITING_GROUPS: readonly CommandGroup[] = [
  CommandGroup.Formatting,
  CommandGroup.Paragraphs,
  CommandGroup.Insert,
  CommandGroup.Tables,
];
const EDITING_IDS: readonly string[] = [
  CommandId.Undo,
  CommandId.Redo,
  CommandId.Cut,
  CommandId.Paste,
  CommandId.PastePlain,
  CommandId.PageBreak,
  'soft-hyphen',
  'track-changes',
  'update-fields',
  'dictate',
];
const READING_IDS: readonly string[] = [
  CommandId.Comment,
  CommandId.ClauseLibrary,
  CommandId.UnlockClause,
];

/**
 * The single list of editor commands. The palette, the shortcuts panel, menu items and tooltips
 * read their labels and keys here; running a command through it remembers it as recent.
 */
@Injectable()
export class CommandRegistryService {
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly dictation = inject(DictationService);
  private readonly files = inject(FileActionsService);
  private readonly storage = inject(StorageService);
  private readonly i18n = inject(I18nService);
  private readonly loader = inject(TranslateLoader, { optional: true });
  private readonly locks = inject(ClauseLockService);
  private readonly sections = inject(SectionMoveService);
  private readonly improve = inject(ImproveService);
  readonly mac = isMacPlatform();
  readonly paletteOpen = signal(false);
  readonly recent = signal<string[]>(
    this.storage.readJson(StorageKey.RecentCommands, [], boundedStrings(MAX_RECENT, 60))
  );
  /** Labels in the other language, so the palette finds a command typed in Arabic or English. */
  private readonly otherLabels = signal<Record<string, string>>({});
  /** Actions only the editor shell can take (its dialogs, printing, saving); set by the shell. */
  private shell: Partial<Record<string, () => unknown>> = {};
  private readonly own = this.buildRunners();
  readonly all: readonly EditorCommand[] = COMMAND_DEFS.map(d => ({
    ...d,
    run: this.runnerFor(d),
    enabled: this.enabledFor(d),
  }));
  private readonly byId = new Map(this.all.map(c => [c.id, c]));
  private otherRequested = false;
  /** Translated labels and formatted shortcuts; a label still equal to its key (translations not loaded) is not kept. */
  private readonly labelCache = new Map<string, string>();
  private readonly keysCache = new Map<string, string>();

  setShellActions(actions: Partial<Record<string, () => unknown>>): void {
    this.shell = { ...this.shell, ...actions };
  }

  get(id: string): EditorCommand | undefined {
    return this.byId.get(id);
  }

  /** The shortcut of a command as this platform writes it, or '' when it has none. */
  kbd(id: string): string {
    const keys = this.byId.get(id)?.keys;
    return keys ? formatKeys(keys, this.mac) : '';
  }

  /** A label with its shortcut, for tooltips: "Bold (Ctrl+B)". */
  tip(id: string, label: string): string {
    const keys = this.kbd(id);
    return keys ? `${label} (${keys})` : label;
  }

  run(id: string): boolean {
    const c = this.byId.get(id);
    if (!c?.run || c.enabled?.() === false) return false;
    this.remember(id);
    c.run();
    return true;
  }

  views(): CommandView[] {
    const other = this.otherLabels();
    return this.all.map(command => {
      const label = this.label(command.label);
      const keys = this.shortcutText(command);
      const texts = [
        label,
        other[command.label] ?? '',
        command.keywords ?? '',
        command.keys ?? '',
      ].filter(Boolean);
      return { command, label, keys, texts, id: command.id };
    });
  }

  search(query: string, filter: (c: EditorCommand) => boolean = () => true): CommandView[] {
    return searchCommands(
      this.views().filter(v => filter(v.command)),
      query,
      this.recent()
    );
  }

  private label(key: string): string {
    const hit = this.labelCache.get(key);
    if (hit !== undefined) return hit;
    const label = this.i18n.t(key);
    if (label !== key) this.labelCache.set(key, label);
    return label;
  }

  private shortcutText(command: EditorCommand): string {
    if (!command.keys) return '';
    let text = this.keysCache.get(command.id);
    if (text === undefined) {
      text = formatKeys(command.keys, this.mac);
      this.keysCache.set(command.id, text);
    }
    return text;
  }

  /** Loads the labels of the language not shown, once, for bilingual search. */
  loadOtherLanguage(): void {
    if (this.otherRequested || !this.loader) return;
    this.otherRequested = true;
    const other = this.i18n.locale === 'ar' ? 'en' : 'ar';
    firstValueFrom(this.loader.getTranslation(other))
      .then(dict => {
        const flat: Record<string, string> = {};
        for (const [k, v] of Object.entries(dict ?? {}))
          if (typeof v === 'string' && k.startsWith('WORD_EDITOR_')) flat[k] = v;
        this.otherLabels.set(flat);
      })
      .catch(() => undefined);
  }

  private remember(id: string): void {
    const list = [id, ...this.recent().filter(r => r !== id)].slice(0, MAX_RECENT);
    this.recent.set(list);
    this.storage.writeJson(StorageKey.RecentCommands, list);
  }

  /** Whether the command has something to run here: its keys, its own runner, or the shell's. */
  private runnable(d: CommandDef): boolean {
    return !d.listOnly && (!!d.viaKeys || !!this.shell[d.id] || !!this.own[d.id]);
  }

  private enabledFor(d: CommandDef): () => boolean {
    const allowed = (): boolean => {
      if (d.id === CommandId.Character && !this.session.features.characterDialog()) return false;
      if (READING_IDS.includes(d.id)) return this.session.ready();
      if (EDITING_IDS.includes(d.id) || EDITING_GROUPS.includes(d.group))
        return this.session.ready() && this.session.canEdit();
      return this.session.ready() || d.id === CommandId.Palette || d.id === CommandId.Shortcuts;
    };
    return () => this.runnable(d) && allowed();
  }

  private runnerFor(d: CommandDef): (() => unknown) | undefined {
    if (d.listOnly) return undefined;
    if (d.viaKeys && d.keys) return () => this.press(d.keys!);
    return () => (this.shell[d.id] ?? this.own[d.id])?.();
  }

  private buildRunners(): Partial<Record<string, () => unknown>> {
    const c = this.commands;
    const s = this.session;
    const side = (panel: SidePanel) => () => s.openSide(panel);
    return {
      [CommandId.Undo]: () => c.undo(),
      [CommandId.Redo]: () => c.redo(),
      [CommandId.Cut]: () => s.view?.copySelection(true),
      [CommandId.Copy]: () => s.view?.copySelection(false),
      [CommandId.Paste]: () => s.view?.pasteClipboard(),
      [CommandId.PastePlain]: () => s.view?.pastePlainText(),
      [CommandId.PageBreak]: () => c.pageAction(PageAction.Break),
      bold: () => c.bold(),
      italic: () => c.italic(),
      underline: () => c.underline(),
      strike: () => c.strike(),
      'font-grow': () => c.growFont(true),
      'font-shrink': () => c.growFont(false),
      [CommandId.Painter]: () => s.togglePainter(false),
      bullets: () => c.list(ListKind.Bullet),
      numbers: () => c.list(ListKind.Number),
      direction: () => c.direction(),
      'paragraph-dialog': () => c.openParagraph(),
      [CommandId.Character]: () => c.openCharacter(),
      [CommandId.DocumentProperties]: () => c.openProperties(),
      [CommandId.SpecialChars]: () => c.openSpecialChars(),
      [CommandId.AutoCorrect]: () => c.openAutoCorrect(),
      [CommandId.Tabs]: () => c.openTabs(),
      [CommandId.SortParagraphsText]: () => c.sortParagraphs(SortKind.Text, true),
      [CommandId.SortParagraphsNumber]: () => c.sortParagraphs(SortKind.Number, true),
      [CommandId.Calculate]: () => c.calculate(),
      [CommandId.CaseSentence]: () => c.changeCaseTo(CaseMode.Sentence),
      [CommandId.CaseLower]: () => c.changeCaseTo(CaseMode.Lower),
      [CommandId.CaseUpper]: () => c.changeCaseTo(CaseMode.Upper),
      [CommandId.CaseTitle]: () => c.changeCaseTo(CaseMode.Title),
      [CommandId.CaseToggle]: () => c.changeCaseTo(CaseMode.Toggle),
      [CommandId.Equation]: () => c.openEquation(),
      [CommandId.Emoji]: () => c.openEmoji(),
      [CommandId.Gif]: () => c.openGif(),
      [CommandId.PasteSpecial]: () => c.openPasteSpecial(),
      [CommandId.Theme]: () => c.openTheme(),
      [CommandId.About]: () => c.openAbout(),
      [CommandId.StyleInspector]: () => c.openStyleInspector(),
      [CommandId.StyleLoad]: () => c.openStyleLoad(),
      [CommandId.ImproveDocument]: () => this.improve.open(),
      [CommandId.FoldAll]: () => c.foldHeadings(true),
      [CommandId.UnfoldAll]: () => c.foldHeadings(false),
      [CommandId.FoldHeading]: () => c.toggleFoldAtCaret(),
      [CommandId.Redact]: () => c.openRedact(),
      [CommandId.Thesaurus]: () => c.openThesaurus(),
      [CommandId.Language]: () => c.openLanguage(),
      [CommandId.NbSpace]: () => c.insertSpecialChar(' '),
      [CommandId.NbHyphen]: () => c.insertSpecialChar('‑'),
      [CommandId.Lrm]: () => c.insertSpecialChar('‎'),
      [CommandId.Rlm]: () => c.insertSpecialChar('‏'),
      [CommandId.SectionUp]: () => this.sections.moveAtCaret(-1),
      [CommandId.SectionDown]: () => this.sections.moveAtCaret(1),
      [CommandId.Link]: () => s.linkOpen.set(true),
      footnote: () => c.note(NoteKind.Footnote),
      endnote: () => c.note(NoteKind.Endnote),
      'insert-table': () => c.tableAction(TableAction.InsertCustom),
      'page-number': () => c.pageNumber(),
      toc: () => c.tocAction(TocAction.Insert),
      header: () => c.editPart(PagePart.Header),
      footer: () => c.editPart(PagePart.Footer),
      [CommandId.LockClause]: () => this.locks.lockSelection(),
      [CommandId.UnlockClause]: () => this.locks.requestUnlock(),
      [CommandId.ClauseLibrary]: side(SidePanel.ClauseLibrary),
      'table-row-above': () => c.tableAction(TableAction.RowAbove),
      'table-row-below': () => c.tableAction(TableAction.RowBelow),
      'table-col-before': () => c.tableAction(TableAction.ColBefore),
      'table-col-after': () => c.tableAction(TableAction.ColAfter),
      'table-row-delete': () => c.tableAction(TableAction.RowDelete),
      'table-col-delete': () => c.tableAction(TableAction.ColDelete),
      'table-properties': () => c.tableAction(TableAction.Properties),
      'track-changes': () => c.toggleTracking(),
      spell: () => s.toggleSpell(),
      'update-fields': () => c.updateFields(),
      'panel-review': side(SidePanel.Review),
      'panel-comments': side(SidePanel.Comments),
      'panel-versions': side(SidePanel.Versions),
      'panel-accessibility': side(SidePanel.Accessibility),
      [CommandId.Palette]: () => this.paletteOpen.set(true),
      [CommandId.Shortcuts]: side(SidePanel.Shortcuts),
      'zoom-in': () => s.zoomStep(0.1),
      'zoom-out': () => s.zoomStep(-0.1),
      'zoom-fit': () => s.setZoom(ZOOM_FIT),
      [CommandId.ReadMode]: () => s.enterReading(),
      [CommandId.FocusMode]: () => s.toggleFocus(),
      'panel-properties': side(SidePanel.Properties),
      'panel-styles': side(SidePanel.Styles),
      'panel-fields': side(SidePanel.Placeholders),
      'panel-outline': side(SidePanel.Outline),
      find: side(SidePanel.Find),
      'go-to-page': () => s.requestGoToPage(),
      dictate: () => this.dictation.toggle(),
      [CommandId.ExportPdf]: () => this.files.requestPdf(PdfKind.Standard),
      [CommandId.ExportPdfA]: () => this.files.requestPdf(PdfKind.Archive),
    };
  }

  /** Runs a command the way its keys would: the engine and the shell see the same key press. */
  private press(keys: string): void {
    const init = keysToEvent(keys);
    const view = this.session.view;
    if (!init || !view) return;
    this.session.focus();
    view.pressKey(init);
  }
}
