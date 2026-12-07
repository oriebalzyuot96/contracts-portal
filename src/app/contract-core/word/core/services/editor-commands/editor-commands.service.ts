import { inject, Injectable } from '@angular/core';
import type { ShapeLook, WrapKind } from '../../../engine/objects';
import {
  InsertAction,
  InsertDialog,
  MARK_PREFIX,
  MORE_SYMBOLS,
  ListKind,
  ReferenceAction,
  NoteKind,
  TODAY,
  PageAction,
  PagePart,
  ParagraphAlign,
  QUICK_TABLE_PREFIX,
  TableAction,
  TocAction,
  TRACKABLE_TABLE_ACTIONS,
} from '../../enums/editor-action.enum';
import {
  DropCapSpec,
  QuickTable,
  Separator,
  SignatureLineSpec,
} from '../../../engine/insert-blocks';
import { StyleAction } from '../../enums/styles.enum';
import { placeholderKey } from '../../../engine/placeholders';
import { StylesService } from '../styles/styles.service';
import { WatermarkService } from '../watermark/watermark.service';
import { PageSetupService } from '../page-setup/page-setup.service';
import { SoundService } from '../sound/sound.service';
import { Cue } from '../../enums/cue.enum';
import { typedLink } from '../../../engine/safe';
import type { Editor, ObjectRef, ParagraphFormat, StackMove } from '../../../engine/editor';
import type { CharFormat } from '../../../engine/char-format';

import type { Crop } from '../../../engine/model';
import { EffectPreset } from '../../../engine/text-effects';
import { stepSize } from '../../utils/font-size.util';
import { DesignChoice, HyphenationAction } from '../../enums/design.enum';
import { ReferencesService } from '../references/references.service';
import { PdfImportService } from '../pdf-import/pdf-import.service';
import { WordOcrLoaderService } from '../ocr/word-ocr-loader.service';
import { OcrSourceKind } from '../../enums/ocr-source.enum';
import { ObjectCommandsService } from '../object-commands/object-commands.service';
import { ChartsService } from '../charts/charts.service';
import { FontworkService } from '../fontwork/fontwork.service';
import { TableFormulaService } from '../table-formula/table-formula.service';
import { todayText } from './editor-commands.util';
import { DialogCommands } from './dialog-commands';
import { runTableEditorAction } from './table-actions';
import type { PicturePlacement } from './models/editor-commands.model';
import type { ReferenceTarget } from './types/editor-commands.types';
import { TableDialogMode } from '../../enums/table-dialog.enum';
import { ReferenceDialogMode, ReferenceShow } from '../../enums/reference-dialog.enum';
import { DropCapMode } from '../../../engine/insert-blocks.enum';

export { todayText } from './editor-commands.util';
export type { PicturePlacement } from './models/editor-commands.model';
export type { ReferenceTarget } from './types/editor-commands.types';

const TABLE_INSERT = /^insert(\d)$/;
const TABLE_SHADE = /^shade:(.*)$/;
const UNDERLINE_COLOR = /^color:(auto|[0-9A-F]{6})$/;
const EFFECT_PRESETS: string[] = Object.values(EffectPreset);

/** Text and layout commands from the toolbar and the context menu, each guarded by the mode. */
@Injectable()
export class EditorCommandsService extends DialogCommands {
  private readonly charts = inject(ChartsService);
  private readonly fontwork = inject(FontworkService);
  private readonly formulas = inject(TableFormulaService);
  private readonly pageSetup = inject(PageSetupService);
  private readonly watermark = inject(WatermarkService);
  private readonly styles = inject(StylesService);
  private readonly sound = inject(SoundService);
  private readonly references = inject(ReferencesService);
  private readonly objects = inject(ObjectCommandsService);
  private readonly pdfImport = inject(PdfImportService);
  private readonly wordOcr = inject(WordOcrLoaderService);

  undo() {
    this.session.run(e => e.undo());
  }
  redo() {
    this.session.run(e => e.redo());
  }
  bold() {
    this.session.run(e => e.toggleRun(['b', 'bCs'], this.session.fmt().bold));
  }
  italic() {
    this.session.run(e => e.toggleRun(['i', 'iCs'], this.session.fmt().italic));
  }
  underline() {
    this.session.run(e => e.toggleUnderline(this.session.fmt().underline));
  }
  strike() {
    this.session.run(e => e.toggleRun(['strike'], this.session.fmt().strike));
  }
  /** The underline menu: a w:u style, or `color:RRGGBB` / `color:auto` for the underline colour. */
  underlineStyle(value: string) {
    if (!value) return;
    const color = UNDERLINE_COLOR.exec(value);
    this.session.run(e =>
      e.setUnderline(color ? { color: color[1] === 'auto' ? null : color[1] } : { val: value })
    );
  }
  textEffect(preset: string) {
    if (EFFECT_PRESETS.includes(preset))
      this.session.run(e => e.setTextEffect(preset as EffectPreset));
  }
  /** Grow Font and Shrink Font: the next size of Word's size list, as Ctrl+Shift+> and Ctrl+Shift+< do. */
  growFont(up: boolean) {
    this.session.run(e => e.setFontSize(stepSize(this.session.fmt().size || 11, up)));
  }
  /** Design > Page Color; an empty value is No Color. Fill Effects and Page Borders open their dialogs. */
  pageColor(hex: string) {
    if (this.session.untracked()) return;
    if (hex === DesignChoice.FillEffects || hex === DesignChoice.PageBorders) {
      const dialog = hex === DesignChoice.FillEffects ? InsertDialog.PageFill : InsertDialog.PageBorders;
      if (this.session.editor && !this.session.refuseReadOnly()) this.session.insertDialog.set(dialog);
      return;
    }
    this.session.run(e => e.setPageColor(hex || null));
  }
  hyphenation(value: string) {
    if (value === HyphenationAction.Optional) return this.session.run(e => e.insertSoftHyphen());
    if (value !== HyphenationAction.Auto && value !== HyphenationAction.None) return;
    if (this.session.untracked()) return;
    this.session.run(e => e.setAutoHyphenation(value === HyphenationAction.Auto));
  }
  /** Word's fixed highlight colours (w:highlight); null takes the highlight off. */
  highlight(colour: string | null) {
    this.session.run(e => e.setRunValue('highlight', colour ? { val: colour } : null));
  }
  /**
   * Inserts a character from the Symbol menu, or today's date as plain text (Word's Insert Date
   * without automatic update, so a signed contract keeps its date), in the document's language.
   */
  insertSymbol(value: string) {
    if (!value) return;
    if (value === MORE_SYMBOLS) return this.openSpecialChars();
    const text = value.startsWith(MARK_PREFIX)
      ? String.fromCodePoint(parseInt(value.slice(MARK_PREFIX.length), 16))
      : value === TODAY
        ? todayText(this.session.fmt().rtl)
        : value;
    this.insertSpecialChar(text);
  }

  /** Opens the Paragraph dialog where the text may change; formatting changes can't be tracked in a forced-tracking mode. */
  openParagraph() {
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.paragraphOpen.set(true);
  }
  applyParagraph(changes: Partial<ParagraphFormat>) {
    this.session.run(e => e.setParagraphFormat(changes));
  }
  /** Opens the Character (Font) dialog where the text may change, when the feature is on. */
  openCharacter() {
    if (!this.session.features.characterDialog()) return;
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.characterOpen.set(true);
  }
  applyCharacter(changes: Partial<CharFormat>) {
    if (Object.keys(changes).length) this.session.run(e => e.setCharacterFormat(changes));
  }
  /** Different first page / odd and even pages, from the header banner; then edits the header that now applies to that page. */
  setHeaderOptions(o: { firstPage?: boolean; evenOdd?: boolean }) {
    const view = this.session.view;
    if (!view || this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.run(e => e.setHeaderOptions(view.sectionOfPage(), o));
    view.reopenPart();
  }
  setFont(v: string) {
    this.session.run(e => e.setFont(v));
  }
  setSize(v: number) {
    this.session.run(e => e.setFontSize(v));
  }
  setColor(hex: string) {
    const v = hex ? hex.replace('#', '').toUpperCase() : 'auto';
    this.session.run(e => e.setRunValue('color', { val: v }));
  }
  setAlign(v: string) {
    this.session.run(e =>
      e.setAlignment(v === ParagraphAlign.Start ? 'left' : v === ParagraphAlign.End ? 'right' : v)
    );
  }
  setLine(v: number) {
    this.session.run(e => e.setLineSpacing(v));
  }
  list(kind: ListKind) {
    this.session.run(e => e.toggleList(kind));
  }
  direction() {
    this.session.run(e => e.setBidi(!this.session.fmt().rtl));
  }
  setStyle(id: string) {
    if (id === StyleAction.New) return this.styles.openNew();
    if (id === StyleAction.Manage) return this.styles.openPane();
    // Built-in headings and title the document lacks are added by the style commands.
    if (!this.session.doc?.styles.styles.has(id)) return void this.styles.apply(id);
    this.session.run(e => e.setParagraphStyle(id));
  }
  pageNumber() {
    this.session.run(e => e.insertField('PAGE', '1'));
  }

  editPart(kind: PagePart) {
    if (this.session.refuseReadOnly() || this.session.untracked()) return;
    this.session.view?.editPart(kind);
  }

  exitStory() {
    this.session.view?.exitStory();
  }

  tableAction(action: string) {
    if (action === TableAction.InsertCustom || action === TableAction.Properties)
      return this.openTableDialog(
        action === TableAction.InsertCustom ? TableDialogMode.Insert : TableDialogMode.Properties
      );
    if (action === TableAction.TextToTable || action === TableAction.TableToText)
      return this.openConversion(action);
    if (action === TableAction.Caption) return this.references.openCaption(null);
    if (action === TableAction.Formula) return this.formulas.open();
    if (this.tableDialogAction(action)) return;
    if (
      !TRACKABLE_TABLE_ACTIONS.some(a => a === action) &&
      this.session.canEdit() &&
      this.session.untracked()
    )
      return;
    this.session.run(e => {
      const size = TABLE_INSERT.exec(action);
      if (size) {
        this.sound.play(Cue.Pop);
        return e.insertTable(+size[1], +size[1]);
      }
      const shade = TABLE_SHADE.exec(action);
      if (shade) return e.shade(shade[1] || null);
      runTableEditorAction(e, action, this.feedback);
    });
  }

  insertTableOf(rows: number, cols: number) {
    this.session.run(e => e.insertTable(rows, cols));
    this.sound.play(Cue.Pop);
  }

  applyTableProperties(p: Parameters<Editor['tableProperties']>[0]) {
    if (p.borders === undefined && p.vAlign === undefined && p.shade === undefined) return;
    this.session.run(e => e.tableProperties(p));
  }

  /** The References menu: Bookmark..., Cross-reference... and Update fields (F9). */
  referenceAction(action: string) {
    if (action === ReferenceAction.Update) return void this.updateFields();
    if (action !== ReferenceAction.Bookmark && action !== ReferenceAction.CrossRef)
      return this.references.action(action);
    if (!this.session.editor || this.session.refuseReadOnly() || this.session.untracked()) return;
    if (this.session.editor.story) return this.feedback.info('WORD_EDITOR_MSG_REF_BODY_ONLY');
    this.session.referenceDialog.set(
      action === 'crossref' ? ReferenceDialogMode.Crossref : ReferenceDialogMode.Bookmark
    );
  }

  addBookmark(name: string): boolean {
    let done = false;
    this.session.run(e => (done = e.insertBookmark(name)));
    if (done) this.sound.play(Cue.Snap);
    else this.feedback.info('WORD_EDITOR_BOOKMARK_RULE');
    return done;
  }

  removeBookmark(name: string) {
    this.session.run(e => e.removeBookmark(name));
  }

  goToBookmark(name: string) {
    const { editor, view } = this.session;
    const at = editor?.bookmarkPos(name);
    if (editor && view && at) view.reveal(editor.para(at.pid), at.off, at.off);
  }

  /** One undo step: a heading gets its hidden _Ref bookmark first, as Word does. */
  insertCrossReference(target: ReferenceTarget, show: ReferenceShow) {
    const view = this.session.view;
    if (!view) return;
    this.session.run(e =>
      e.group(() => {
        const name = target.kind === 'heading' ? e.headingBookmark(target.pid) : target.name;
        e.insertCrossReference(name, show, view.pageOf);
      })
    );
  }

  /** F9: brings every cross-reference up to date with its text and page, and says how many changed. */
  updateFields(): boolean {
    const view = this.session.view;
    if (!view || this.session.refuseReadOnly()) return true;
    let changed = 0;
    this.session.run(e => (changed = e.updateAllFields(view.pageOf)));
    this.feedback.info(changed ? 'WORD_EDITOR_MSG_REFS_UPDATED' : 'WORD_EDITOR_MSG_REFS_CURRENT', {
      n: changed,
    });
    return true;
  }

  applyPictureLook(ref: ObjectRef, look: { alt?: string; crop?: Crop | null }) {
    this.objects.applyPictureLook(ref, look);
  }
  applyShapeLook(ref: ObjectRef, look: ShapeLook) {
    this.objects.applyShapeLook(ref, look);
  }
  fillShapeWithPicture(ref: ObjectRef, file: File): Promise<void> {
    return this.objects.fillShapeWithPicture(ref, file);
  }
  arrange(move: StackMove, ref = this.session.view?.selectedObject ?? null): boolean {
    return this.objects.arrange(move, ref);
  }

  applyLink(url: string) {
    if (!url || this.session.untracked()) return;
    // Script, data and file addresses are refused; a bare domain becomes https://.
    const safe = typedLink(url);
    if (safe) this.session.run(e => e.setLink(safe));
    else this.feedback.info('WORD_EDITOR_ERR_LINK_UNSAFE');
  }

  removeLink() {
    if (!this.session.untracked()) this.session.run(e => e.removeLink());
  }

  note(kind: NoteKind) {
    const { editor, view } = this.session;
    if (!editor || !view) return;
    if (this.session.refuseReadOnly() || this.session.untracked()) return;
    view.enterNote(editor.insertNote(kind));
  }

  tocAction(action: string) {
    if (action !== TocAction.Insert && action !== TocAction.Update)
      return this.references.tocAction(action);
    const view = this.session.view;
    if (!view || (this.session.canEdit() && this.session.untracked())) return;
    const pageOf = view.pageOf;
    if (action === TocAction.Insert) this.session.run(e => e.insertToc(pageOf));
    // Page numbers depend on the contents' own length, so the update runs after the insert settled.
    else this.session.run(e => e.updateToc(pageOf));
  }

  pageAction(action: string) {
    if (action === PageAction.Setup) return this.pageSetup.show();
    const view = this.session.view;
    if (!view || this.session.refuseReadOnly()) return;
    if (action === PageAction.Watermark) return this.watermark.show();
    if (action !== PageAction.Break && this.session.untracked()) return;
    let done = true;
    if (action === PageAction.Break) this.session.run(e => (done = e.insertPageBreak()));
    else if (action === PageAction.SectionNext)
      this.session.run(e => (done = e.insertSectionBreak('nextPage')));
    else if (action === PageAction.SectionContinuous)
      this.session.run(e => (done = e.insertSectionBreak('continuous')));
    else if (action === PageAction.SectionEven)
      this.session.run(e => (done = e.insertSectionBreak('evenPage')));
    else if (action === PageAction.SectionOdd)
      this.session.run(e => (done = e.insertSectionBreak('oddPage')));
    else if (action === PageAction.Blank) this.session.run(e => (done = e.insertBlankPage()));
    else if (action === PageAction.Delete && view.pageCount <= 1) {
      this.feedback.info('WORD_EDITOR_MSG_ONE_PAGE');
      return;
    } else {
      const range = view.pageRange(view.currentPage());
      done = !!range;
      if (range)
        this.session.run(
          e => (done = action === PageAction.Delete ? e.deletePage(range) : e.duplicatePage(range))
        );
    }
    if (!done) this.feedback.info('WORD_EDITOR_MSG_PAGE_ACTION_REFUSED');
  }

  toggleTracking() {
    if (this.session.forcedTracking()) return this.feedback.info('WORD_EDITOR_MSG_TRACKING_FORCED');
    const { editor, doc } = this.session;
    if (!editor || !doc) return;
    editor.setTracking(!doc.trackRevisions);
    this.session.focus();
  }

  openInsertPicture(file: File | null, at: { x: number; y: number } | null = null): void {
    this.objects.openInsertPicture(file, at);
  }
  textWidthPx(): number | null {
    return this.objects.textWidthPx();
  }
  insertImage(file: Blob, placement: PicturePlacement = {}): Promise<boolean> {
    return this.objects.insertImage(file, placement);
  }
  insertShape(action: string): Promise<void> {
    return this.objects.insertShape(action);
  }
  setWrap(kind: WrapKind): Promise<void> {
    return this.objects.setWrap(kind);
  }
  removeSelected() {
    this.objects.removeSelected();
  }
  objectAction(action: string): Promise<void> {
    return this.objects.objectAction(action);
  }
  toggleSelectObjects() {
    this.objects.toggleSelectObjects();
  }

  /** Inserts the placeholder for a typed name; false, with the naming rule shown, when it cannot be one. */
  addPlaceholder(name: string): boolean {
    if (!this.session.editor) return false;
    const key = placeholderKey(name, this.session.placeholderSyntax());
    if (!key) {
      this.feedback.info('WORD_EDITOR_MSG_PLACEHOLDER_NAME');
      return false;
    }
    if (this.session.refuseReadOnly()) return false;
    this.session.run(e => e.insertPlaceholder(key));
    return true;
  }

  /** The Insert menu: Date and Time, Drop Cap, Signature Line and Chart open their dialogs; a Quick Table goes straight in. */
  insertAction(action: string) {
    const ed = this.session.editor;
    if (!action || !ed || this.session.refuseReadOnly()) return;
    if (action.startsWith(QUICK_TABLE_PREFIX))
      return this.insertQuickTable(action.slice(QUICK_TABLE_PREFIX.length) as QuickTable);
    if (action === InsertAction.DateTime)
      return this.session.insertDialog.set(InsertDialog.DateTime);
    if (action === InsertAction.HorizontalLine) return this.session.run(e => void e.insertHorizontalLine());
    if (action === InsertAction.ColumnBreak) return this.session.run(e => void e.insertColumnBreak());
    if (action === InsertAction.SpecialChars) return this.openSpecialChars();
    if (action === InsertAction.Equation) return this.openEquation();
    if (action === InsertAction.AutoCorrect) return this.openAutoCorrect();
    if (action === InsertAction.Field) return this.session.insertDialog.set(InsertDialog.Field);
    if (action === InsertAction.ImportPdf) return this.pdfImport.request();
    if (action === InsertAction.OcrPicture) return void this.wordOcr.request(OcrSourceKind.Picture);
    if (action === InsertAction.OcrPdf) return void this.wordOcr.request(OcrSourceKind.Pdf);
    if (action === InsertAction.OcrImage) return void this.wordOcr.request(OcrSourceKind.Image);
    if (this.moreInsert(action)) return;
    if (this.session.untracked()) return;
    if (action === InsertAction.DropCap) {
      if (ed.story || ed.cellAt()) return this.feedback.info('WORD_EDITOR_MSG_DROP_CAP_BODY');
      return this.session.insertDialog.set(InsertDialog.DropCap);
    }
    if (action === InsertAction.Chart) return this.charts.openInsert();
    if (action === InsertAction.Fontwork) return this.fontwork.openInsert();
    if (action === InsertAction.SignatureLine)
      this.session.insertDialog.set(InsertDialog.SignatureLine);
  }

  applyDropCap(spec: DropCapSpec): boolean {
    let done = false;
    this.session.run(e => (done = e.setDropCap(spec)));
    if (!done && spec.mode !== DropCapMode.None)
      this.feedback.info('WORD_EDITOR_MSG_DROP_CAP_LETTER');
    return done;
  }

  /** Inserts a signature line and, when asked, a signature field over it for the signer to sign. */
  insertSignatureLine(spec: SignatureLineSpec, withField: boolean) {
    this.session.run(e => e.insertSignatureLine(spec));
    if (withField && this.session.features.signatures())
      this.session.view?.addFieldAtCaret('Signature');
    this.sound.play(Cue.Pop);
  }

  insertQuickTable(kind: QuickTable) {
    if (!Object.values(QuickTable).includes(kind) || this.session.untracked()) return;
    this.session.run(e => e.insertQuickTable(kind));
    this.sound.play(Cue.Pop);
  }

  convertTextToTable(sep: Separator, cols: number) {
    let done = false;
    this.session.run(e => (done = e.convertTextToTable(sep, cols)));
    if (!done) this.feedback.info('WORD_EDITOR_MSG_TEXT_TO_TABLE');
  }

  convertTableToText(sep: Separator) {
    this.session.run(e => e.convertTableToText(sep));
  }
}
