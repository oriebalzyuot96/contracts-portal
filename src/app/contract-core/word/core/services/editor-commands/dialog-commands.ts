import { inject } from '@angular/core';
import { InsertAction, InsertDialog, TableAction } from '../../enums/editor-action.enum';
import type { CellBorderSpec } from '../../../engine/cell-borders';
import type { PageFill } from '../../../engine/page-fill';
import {
  type LegacyField,
  type LegacyFormSpec,
  insertLegacyField,
  legacyFieldAt,
  toggleLegacyCheck,
  updateLegacyField,
} from '../../../engine/legacy-form';
import { type TableLookOptions, readTableLook, tableStyleOf } from '../../../engine/table-styles';
import { pickFile } from '../../utils/pick-file.util';
import { TableDialogMode } from '../../enums/table-dialog.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import type { AutoCorrectOptions } from '../../../engine/autocorrect';
import type { DocProps } from '../../../engine/core-props';
import type { LanguageScope } from '../../../engine/language';
import type { TabStop } from '../../../engine/styles.types';
import { matchCase, synonymsOf } from '../../../engine/thesaurus';
import type { RedactSpec } from '../../../engine/redact';
import type { CaseMode } from '../../../engine/change-case';
import type { SortKind } from '../../../engine/table-sort';
import type { Editor, ObjectRef } from '../../../engine/editor';
import { TableStylePreview, type TableStyleSpec } from '../../../engine/table-style-preview';
import { safeLink } from '../../../engine/safe';
import { R_NS, W_NS } from '../../../engine/xml';
import type { NoteSettings } from '../../../engine/note-settings';
import type { ThemeChange } from '../../../engine/doc-theme';
import { type DrawPoint, enoughPoints, type FreeformKind, freeformGeometry } from '../../../engine/freeform';
import type { RowHeight, TableWidth } from '../../../engine/table-arrange';
import type { ObjectGeometry } from '../../../features/editor/shape-dialog/models/shape-dialog.model';
import type { TableSortSpec } from '../../../engine/table-sort';
import { EditorSessionService } from '../editor-session/editor-session.service';
import { FeedbackService } from '../feedback/feedback.service';
import { StorageService } from '../storage/storage.service';
import { InsertGalleryService } from '../insert-gallery/insert-gallery.service';

const FREEFORM_TOP_PX = 96;
const TEXT_FILE_TYPES = '.docx,.docm,.dotx,.dotm,.txt,text/plain';

/** Commands that open the small editor dialogs and apply what they return; the base of the commands service. */
export abstract class DialogCommands {
  protected readonly session = inject(EditorSessionService);
  protected readonly feedback = inject(FeedbackService);
  protected readonly storage = inject(StorageService);
  protected readonly insertGallery = inject(InsertGalleryService);

  /** Opens the Set language dialog where the text may change. */
  openLanguage() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.Language);
  }

  setLanguage(tag: string, scope: LanguageScope) {
    this.session.run(e => e.setLanguage(tag, scope));
  }

  /** Opens the Thesaurus for the word at the caret; says so when the list has no synonyms for it. */
  openThesaurus() {
    const target = this.session.editor?.thesaurusTarget();
    if (!target || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (!synonymsOf(target.text).length)
      return this.feedback.info('WORD_EDITOR_THESAURUS_NONE', { word: target.text.trim() });
    this.session.insertDialog.set(InsertDialog.Thesaurus);
  }

  /** Replaces the looked-up word with a synonym in its capitalisation, as one undo step. */
  replaceWithSynonym(target: { pid: number; start: number; end: number; text: string }, synonym: string) {
    this.session.run(e => {
      const p = e.paragraphs().find(x => x.id === target.pid);
      if (p) e.replaceOne(p, target.start, target.end, matchCase(target.text, synonym));
    });
  }

  /** Opens the Redact dialog; redaction removes text for good, so it is refused while changes are tracked. */
  openRedact() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (this.session.editor.isTracking) return this.feedback.info('WORD_EDITOR_REDACT_TRACKING');
    this.session.insertDialog.set(InsertDialog.Redact);
  }

  /** Blacks out what the spec matches, or the selection when `selection` is set; says how much was redacted. */
  redact(spec: RedactSpec, selection: boolean): number {
    let done = 0;
    this.session.run(e => {
      if (selection) done = e.redactSelection() ? 1 : 0;
      else done = e.redact(spec);
    });
    this.feedback.info(done ? 'WORD_EDITOR_REDACT_DONE' : 'WORD_EDITOR_REDACT_NOTHING', { n: done });
    return done;
  }

  /** Sets the size, rotation and page position of an object from numbers, as one undo step. */
  applyObjectGeometry(ref: ObjectRef, g: ObjectGeometry) {
    this.session.run(e => {
      const info = e.objectInfo(ref);
      if (!info) return;
      e.beginObjectEdit();
      if (g.w !== undefined || g.h !== undefined) e.resizeObject(ref, g.w ?? info.widthPx, g.h ?? info.heightPx);
      if (g.rot !== undefined && info.turnable) e.turnObject(ref, { ...info.xf, rot: ((g.rot % 360) + 360) % 360 }, false);
      if (g.x !== undefined && g.y !== undefined && info.kind === 'anchor') e.moveObject(ref, g.x, g.y);
    });
  }

  /** Insert menu items that open a dialog or a picker of their own; true when the action was one of them. */
  protected moreInsert(action: string): boolean {
    if (this.insertGallery.action(action)) return true;
    if (action === InsertAction.Emoji) {
      this.openEmoji();
      return true;
    }
    if (action === InsertAction.Gif) {
      this.openGif();
      return true;
    }
    if (action === InsertAction.LegacyForm) {
      this.openLegacyForm();
      return true;
    }
    if (action === InsertAction.QrCode) {
      this.session.insertDialog.set(InsertDialog.Qr);
      return true;
    }
    if (action !== InsertAction.TextFromFile) return false;
    void this.insertTextFromFile();
    return true;
  }

  /** Text from file: a .docx or .txt chosen from disk goes in at the caret as one undo step. */
  async insertTextFromFile(file?: File | null): Promise<void> {
    const chosen = file ?? (await pickFile(TEXT_FILE_TYPES));
    if (!chosen || !this.session.editor || this.session.refuseReadOnly()) return;
    try {
      if (/.txt$/i.test(chosen.name) || chosen.type === 'text/plain') {
        const text = (await chosen.text()).replace(/^﻿/, '');
        if (text.trim()) return this.session.run(e => e.insertText(text, ''));
      } else {
        const { insertFileContent } = await import('../../../engine/insert-file');
        const bytes = new Uint8Array(await chosen.arrayBuffer());
        if (await insertFileContent(this.session.editor, bytes)) return this.session.run(() => undefined);
      }
      this.feedback.info('WORD_EDITOR_MSG_FILE_EMPTY');
    } catch (err) {
      this.feedback.fail(err, 'WORD_EDITOR_ERR_INSERT_FILE');
    }
  }

  /** Folds every heading that has content under it, or unfolds them all. */
  foldHeadings(on: boolean) {
    this.session.view?.foldAll(on);
    this.session.view?.focus();
  }

  /** Folds or unfolds the heading at the caret, or the nearest one above it. */
  toggleFoldAtCaret() {
    const { editor, view } = this.session;
    if (!editor || !view) return;
    const caret = editor.currentPara();
    const paragraphs = editor.paragraphs();
    for (let i = paragraphs.findIndex(p => p === caret); i >= 0; i--) {
      if (editor.headingLevel(paragraphs[i]) === null) continue;
      view.toggleFold(paragraphs[i]);
      return view.focus();
    }
  }

  /** The address of the link at the caret: its URL, or #bookmark for a link inside the document. */
  linkAddressAtCaret(): string | null {
    const { editor, doc } = this.session;
    const link = editor?.linkAt();
    if (!link || !doc) return null;
    const id = link.wrap.el.getAttributeNS(R_NS, 'id');
    if (id) return doc.linkTarget(id);
    const anchor = link.wrap.el.getAttributeNS(W_NS, 'anchor');
    return anchor ? `#${anchor}` : null;
  }

  /** Follows the link at the caret in a new tab, or goes to its bookmark; unsafe addresses are refused. */
  openLinkAtCaret() {
    const safe = safeLink(this.linkAddressAtCaret());
    if (!safe) return this.feedback.info('WORD_EDITOR_MSG_LINK_UNSAFE');
    if (safe.kind === 'url') window.open(safe.href, '_blank', 'noopener,noreferrer');
    else {
      const pos = this.session.editor?.bookmarkPos(safe.name);
      if (pos) this.session.view?.reveal(this.session.editor!.paragraphs().find(p => p.id === pos.pid)!, pos.off, pos.off);
    }
  }

  async copyLinkAtCaret(): Promise<void> {
    const address = this.linkAddressAtCaret();
    if (!address) return;
    await navigator.clipboard?.writeText(address).catch(() => undefined);
    this.feedback.info('WORD_EDITOR_MSG_LINK_COPIED');
  }

  /** Opens Load styles from another file. */
  openStyleLoad() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.StyleLoad);
  }

  /** Opens the style inspector for the caret. */
  openStyleInspector() {
    if (this.session.editor) this.session.insertDialog.set(InsertDialog.StyleInspector);
  }

  /** Opens Help and About. */
  openAbout() {
    this.session.insertDialog.set(InsertDialog.About);
  }

  /** Opens the document theme dialog (colour and font schemes). */
  openTheme() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.Theme);
  }

  applyTheme(change: ThemeChange) {
    this.session.run(e => e.applyTheme(change));
  }

  applyNoteSettings(settings: NoteSettings) {
    this.session.run(e => e.setNoteSettings(settings));
  }

  /** Opens Paste Special, which lists what the clipboard holds. */
  openPasteSpecial() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.PasteSpecial);
  }

  /** Opens the Mashroo3Hub-style emoji panel. */
  openEmoji() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.Emoji);
  }

  /** Opens the Mashroo3Hub-style GIF panel (curated GIPHY tiles). */
  openGif() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.Gif);
  }

  /** Opens the freeform drawing dialog (polygon, polyline, curve). */
  openFreeform() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.Freeform);
  }

  /** Inserts the drawn freeform near the top of the current page, centred, and selects it. */
  async applyFreeform(points: readonly DrawPoint[], kind: FreeformKind): Promise<void> {
    const { editor, view } = this.session;
    if (!editor || !view || !enoughPoints(points, kind) || this.session.refuseReadOnly()) return;
    const box = freeformGeometry(points, kind);
    const pageW = (view.pageSizePt(view.currentPage()).width * 4) / 3;
    const ref = await editor.insertFreeform(points, kind, Math.max(0, (pageW - box.w) / 2), FREEFORM_TOP_PX);
    view.selectObject(ref);
    this.session.focus();
  }

  /** Opens the Equation dialog, for a new equation or the one at the caret. */
  openEquation() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.Equation);
  }

  applyEquation(omml: Element, target: { pid: number; index: number } | null) {
    this.session.run(e => e.insertEquation(omml, target));
  }

  /** Rewrites the selected text, or the word at the caret, in the chosen case. */
  changeCaseTo(mode: CaseMode) {
    this.session.run(e => void e.changeCase(mode));
  }

  /** Orders the selected paragraphs; tells the person when the selection cannot be ordered. */
  sortParagraphs(kind: SortKind, ascending: boolean) {
    this.session.run(e => {
      if (!e.sortSelectedParagraphs(kind, ascending)) this.feedback.info('WORD_EDITOR_SORT_PARAGRAPHS_NONE');
    });
  }

  /** Calculates the selected expression (Word's Calculate) and writes the result after it. */
  calculate() {
    this.session.run(e => {
      if (e.calculateSelection() === null) this.feedback.info('WORD_EDITOR_CALCULATE_NONE');
    });
  }

  /** Opens the Tabs dialog where the text may change. */
  openTabs() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.Tabs);
  }

  applyTabs(stops: TabStop[], defaultTwips: number) {
    this.session.run(e =>
      e.group(() => {
        e.setTabs(stops);
        e.setDefaultTab(defaultTwips);
      })
    );
  }

  openAutoCorrect() {
    if (!this.session.editor) return;
    this.session.insertDialog.set(InsertDialog.AutoCorrect);
  }

  setAutoCorrect(options: AutoCorrectOptions) {
    this.session.autoCorrect.set(options);
    this.storage.writeJson(StorageKey.AutoCorrect, options);
  }

  /** Opens the Special character dialog where the text may change. */
  openSpecialChars() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.SpecialChars);
  }

  /** Puts one character, a formatting mark included, in at the caret. */
  insertSpecialChar(char: string) {
    if (this.session.refuseReadOnly()) return;
    this.session.run(e => e.insertText(char, ''));
  }
  openProperties() {
    if (this.session.editor) this.session.propertiesOpen.set(true);
  }
  applyProperties(title: string, props: DocProps) {
    if (this.session.refuseReadOnly()) return;
    this.session.run(e => e.setProperties(title, props));
  }
  /** The table menu items that open a dialog of their own: sort, size, and cell borders and shading. */
  protected tableDialogAction(action: string): boolean {
    if (action === TableAction.InsertGrid) this.insertGallery.openTableGrid();
    else if (action === TableAction.Sort) this.openTableSort();
    else if (action === TableAction.Size) this.openTableSize();
    else if (action === TableAction.CellLook) this.openCellLook();
    else if (action === TableAction.Style) this.openTableStyle();
    else return false;
    return true;
  }

  /** Sets the page background: a colour with a gradient or picture over it, or both empty for none. */
  applyPageFill(hex: string | null, fill: PageFill | null) {
    if (!this.session.untracked()) this.session.run(e => e.setPageFill(hex, fill));
  }

  openLegacyForm() {
    if (this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.LegacyForm);
  }

  /** The legacy form field at the caret, or null. */
  legacyFormNow(): LegacyField | null {
    return this.session.editor ? legacyFieldAt(this.session.editor) : null;
  }

  applyLegacyForm(spec: LegacyFormSpec, editing: LegacyField | null) {
    this.session.run(e => (editing ? updateLegacyField(e, editing, spec) : insertLegacyField(e, spec)));
  }

  toggleLegacyCheckAtCaret() {
    const field = this.legacyFormNow();
    if (field) this.session.run(e => toggleLegacyCheck(e, field));
  }

  protected openCellLook() {
    if (!this.session.editor?.cellAt() || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.CellLook);
  }

  protected openTableStyle() {
    if (!this.session.editor?.cellAt() || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.insertDialog.set(InsertDialog.TableStyle);
  }

  /** The style and look options of the table at the caret. */
  tableStyleNow(): { style: string | null; look: TableLookOptions } | null {
    const table = this.session.editor?.cellAt()?.table;
    return table ? { style: tableStyleOf(table), look: readTableLook(table) } : null;
  }

  /** Applies a style and look options to the tables the gallery reaches, as one undo step. */
  applyTableStyle(spec: TableStyleSpec) {
    this.stylePreview?.preview.release();
    this.session.run(e => e.tableStyleLook(spec));
  }

  private stylePreview: { editor: Editor; preview: TableStylePreview } | null = null;

  /** Shows a style on the tables the gallery reaches without editing them; null puts them back. */
  previewTableStyle(spec: TableStyleSpec | null) {
    const editor = this.session.editor;
    if (!editor) return;
    if (this.stylePreview?.editor !== editor)
      this.stylePreview = {
        editor,
        preview: new TableStylePreview(editor, () => this.session.view?.redrawQuietly()),
      };
    if (spec) this.stylePreview.preview.show(spec);
    else this.stylePreview.preview.clear();
  }

  applyCellLook(spec: { borders?: CellBorderSpec; shade?: string | null }) {
    this.session.run(e => e.tableCellLook(spec));
  }

  protected openTableSort() {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (!ed.cellAt()) return this.feedback.info('WORD_EDITOR_MSG_TABLE_CARET');
    if (!ed.tableSortInfo()?.sortable) return this.feedback.info('WORD_EDITOR_MSG_TABLE_SORT_MERGED');
    this.session.insertDialog.set(InsertDialog.SortTable);
  }

  protected openTableSize() {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (!ed.cellAt()) return this.feedback.info('WORD_EDITOR_MSG_TABLE_CARET');
    this.session.insertDialog.set(InsertDialog.TableSize);
  }

  applyTableSize(width: TableWidth, height: RowHeight) {
    this.session.run(e => e.setTableSize(width, height));
  }

  sortTable(spec: TableSortSpec) {
    this.session.run(e => e.tableSort(spec));
  }


  /** A document field (page count, title, author, a custom property) with the value it shows now; tracked changes take the text. */
  insertDocumentField(code: string, text: string) {
    this.session.run(e => (e.isTracking ? e.insertText(text, '') : e.insertField(code, text)));
  }

  /** A date as plain text, or as a DATE or TIME field that Word brings up to date; tracked changes take the text. */
  insertDateTime(text: string, code: string | null) {
    if (!text) return;
    this.session.run(e =>
      code && !e.isTracking ? e.insertField(code, text) : e.insertText(text, '')
    );
  }

  protected openTableDialog(mode: TableDialogMode) {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (mode === 'properties' && !ed.cellAt())
      return this.feedback.info('WORD_EDITOR_MSG_TABLE_CARET');
    this.session.tableDialog.set(mode);
  }

  protected openConversion(action: TableAction) {
    const ed = this.session.editor;
    if (!ed || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (action === TableAction.TableToText) {
      if (!ed.cellAt()) return this.feedback.info('WORD_EDITOR_MSG_TABLE_CARET');
      return this.session.insertDialog.set(InsertDialog.TableToText);
    }
    if (!ed.textToTableSource()) return this.feedback.info('WORD_EDITOR_MSG_TEXT_TO_TABLE');
    this.session.insertDialog.set(InsertDialog.TextToTable);
  }
}
