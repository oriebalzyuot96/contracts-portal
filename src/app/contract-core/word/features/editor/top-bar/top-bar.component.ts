import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import { EditorMode } from '../../../core/enums/editor-mode.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ProtectionService } from '../../../core/services/protection/protection.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ThemeService } from '../../../core/services/theme/theme.service';
import { AppearanceService } from '../../../core/services/appearance/appearance.service';
import { EditorFeaturesService } from '../../../core/services/editor-features/editor-features.service';
import { BookReaderService } from '../../../core/services/book-reader/book-reader.service';
import { ReadAloudService } from '../../../core/services/read-aloud/read-aloud.service';
import { FIELD_MODES } from '../../../core/enums/editor-mode.enum';
import { ThemeMode } from '../../../core/enums/theme.enum';
import { TranslatePipe } from '@ngx-translate/core';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Button } from '../../../shared/ui/button/button.component';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';
import { Icon } from '../../../shared/ui/icon/icon.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { ExportAction } from './enums/export-action.enum';
import { MODES } from '../constants/editor.constants';
import { DisplayPanel } from '../display-panel/display-panel.component';
import { Skeleton } from '../../../shared/ui/skeleton/skeleton.component';
import { DocumentFormat } from '../../../core/enums/document-format.enum';
import { ViewportService } from '../../../core/services/viewport/viewport.service';
import { MatMenuTrigger } from '@angular/material/menu';
import { SheetThemeService } from 'src/app/core/services/appearance/sheet-theme.service';
import { SheetThemeMenuComponent } from 'src/app/shared/components/layout/sheet-theme-menu/sheet-theme-menu.component';

/** Dropdown value that turns the user picker into a name field. */
const ADD_USER = '__add';

/** Brand, modes, the current person, file actions and saving. */
@Component({
  selector: 'dc-wce-top-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, DisplayPanel, Dropdown, FileButton, Icon, IconButton, Skeleton, TextField, TranslatePipe, MatMenuTrigger, SheetThemeMenuComponent],
  templateUrl: './top-bar.component.html',
  styleUrl: './top-bar.component.scss',
  host: { '(document:keydown.code.alt.shift.keya)': 'onDocKey($event)' },
})
export class TopBar {
  protected readonly sheetLookOn = inject(SheetThemeService).enabled;
  protected readonly session = inject(EditorSessionService);
  protected readonly protection = inject(ProtectionService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly theme = inject(ThemeService);
  protected readonly appearance = inject(AppearanceService);
  protected readonly features = inject(EditorFeaturesService);
  protected readonly reader = inject(ReadAloudService);
  protected readonly bookReader = inject(BookReaderService);
  protected readonly viewport = inject(ViewportService);
  protected readonly dark = computed(() => this.theme.mode() === ThemeMode.Dark);
  /** A file is being opened; the open buttons wait. */
  readonly opening = input(false);
  /** Hosted by a page that owns the file: no open, new, sample or download-save buttons. */
  readonly embedded = input(false);
  /** The document is open for viewing only: no mode switcher. */
  readonly viewOnly = input(false);
  readonly saving = input(false);
  readonly exporting = input(false);
  readonly modeChange = output<EditorMode>();
  readonly fileChosen = output<File>();
  readonly newDocument = output<void>();
  readonly openSample = output<void>();
  readonly downloadCopy = output<void>();
  readonly exportPdf = output<void>();
  readonly exportPdfA = output<void>();
  readonly exportSigned = output<void>();
  readonly exportJson = output<void>();
  /** ODT, EPUB, HTML or text. */
  readonly exportAs = output<DocumentFormat>();
  readonly print = output<void>();
  readonly save = output<void>();

  protected readonly modes = computed(() => (this.features.signatures() ? MODES : MODES.filter((m) => !FIELD_MODES.includes(m.id))));
  protected readonly allowedModes = computed(() => new Set(this.modes().filter((m) => this.protection.modeAllowed(m.id)).map((m) => m.id)));
  private readonly allExportOptions: DropdownOption<ExportAction | ''>[] = [
    { value: ExportAction.Docx, label: this.i18n.t('WORD_EDITOR_EXPORT_DOCX'), icon: 'download', testId: 'export-docx' },
    { value: ExportAction.Pdf, label: this.i18n.t('WORD_EDITOR_EXPORT_PDF'), icon: 'filePdf', testId: 'export-pdf' },
    { value: ExportAction.PdfA, label: this.i18n.t('WORD_EDITOR_EXPORT_PDFA'), icon: 'filePdf', testId: 'export-pdfa' },
    { value: ExportAction.Odt, label: this.i18n.t('WORD_EDITOR_EXPORT_ODT'), icon: 'download', testId: 'export-odt' },
    { value: ExportAction.Epub, label: this.i18n.t('WORD_EDITOR_EXPORT_EPUB'), icon: 'download', testId: 'export-epub' },
    { value: ExportAction.Html, label: this.i18n.t('WORD_EDITOR_EXPORT_HTML'), icon: 'download', testId: 'export-html' },
    { value: ExportAction.Text, label: this.i18n.t('WORD_EDITOR_EXPORT_TEXT'), icon: 'download', testId: 'export-text' },
    { value: ExportAction.Doc, label: this.i18n.t('WORD_EDITOR_EXPORT_DOC'), icon: 'download', testId: 'export-doc' },
    { value: ExportAction.Rtf, label: this.i18n.t('WORD_EDITOR_EXPORT_RTF'), icon: 'download', testId: 'export-rtf' },
    { value: ExportAction.Template, label: this.i18n.t('WORD_EDITOR_EXPORT_TEMPLATE'), icon: 'download', testId: 'export-template' },
    { value: ExportAction.Signed, label: this.i18n.t('WORD_EDITOR_EXPORT_SIGNED'), icon: 'signature', testId: 'export-signed' },
    { value: ExportAction.Json, label: this.i18n.t('WORD_EDITOR_EXPORT_JSON'), icon: 'layers', testId: 'export-json' },
    { value: ExportAction.Print, label: this.i18n.t('WORD_EDITOR_EXPORT_PRINT'), icon: 'print', testId: 'export-print' },
  ];
  /** Signed and JSON export only exist with signature fields; PDF and PDF/A only where PDF export is on. */
  protected readonly exportOptions = computed(() => {
    const signatures = this.features.signatures();
    const pdf = this.features.exportPdf();
    return this.allExportOptions.filter(
      (o) =>
        (signatures || (o.value !== ExportAction.Signed && o.value !== ExportAction.Json)) &&
        (pdf || (o.value !== ExportAction.Pdf && o.value !== ExportAction.PdfA)),
    );
  });
  /** On phones the secondary buttons share one menu so the bar stays on a single row. */
  protected readonly moreOptions = computed<DropdownOption[]>(() => {
    const t = (key: Parameters<I18nService['t']>[0]) => this.i18n.t(key);
    const f = this.features;
    const dark = this.dark();
    const looks = this.appearance.advanced() ? 'WORD_EDITOR_LOOK_SIMPLE' : 'WORD_EDITOR_LOOK_ADVANCED';
    return [
      ...(this.embedded() ? [] : [
        { value: 'new', label: t('WORD_EDITOR_NEW_DOCUMENT'), icon: 'filePlus', testId: 'more-new' },
        { value: 'sample', label: t('WORD_EDITOR_OPEN_SAMPLE'), icon: 'sparkles', testId: 'more-sample' },
      ]),
      ...(f.protection() ? [{ value: 'protect', label: t('WORD_EDITOR_RESTRICT_EDITING'), icon: 'lock', testId: 'more-protect' }] : []),
      ...(f.display() ? [{ value: 'display', label: t('WORD_EDITOR_DISPLAY_TITLE'), icon: 'accessibility', testId: 'more-display' }] : []),
      ...(this.appearance.switchShown() ? [{ value: 'look', label: t(looks), icon: 'sparkles', testId: 'more-look' }] : []),
      ...(f.theme() ? [{ value: 'theme', label: t(dark ? 'WORD_EDITOR_THEME_TO_LIGHT' : 'WORD_EDITOR_THEME_TO_DARK'), icon: dark ? 'sun' : 'moon', testId: 'more-theme' }] : []),
    ] as DropdownOption[];
  });
  protected readonly addingUser = signal(false);
  /** The display and accessibility panel (Alt+Shift+A). */
  protected readonly displayOpen = signal(false);
  protected readonly userOptions = computed<DropdownOption[]>(() => [
    ...this.session.users().map((u) => ({ value: u, label: u })),
    { value: ADD_USER, label: this.i18n.t('WORD_EDITOR_USER_ADD') },
  ]);

  protected pickUser(v: string) {
    if (v === ADD_USER) this.addingUser.set(true);
    else this.session.pickUser(v);
  }

  protected addUser(name: string) {
    this.addingUser.set(false);
    this.session.addUser(name);
  }

  /** Alt+Shift+A opens or closes the display panel while the keyboard is in this editor (or nowhere). */
  protected onDocKey(event: Event) {
    const e = event as KeyboardEvent;
    if (!this.features.display() || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== 'KeyA') return;
    const root = this.host.nativeElement.closest('.wce-root');
    if (e.target instanceof Node && e.target !== document.body && !root?.contains(e.target)) return;
    e.preventDefault();
    this.displayOpen.update((v) => !v);
  }

  protected runMore(action: string) {
    if (action === 'new') this.newDocument.emit();
    else if (action === 'sample') this.openSample.emit();
    else if (action === 'protect') this.protection.dialogOpen.set(true);
    else if (action === 'display') this.displayOpen.set(true);
    else if (action === 'look') this.appearance.toggle();
    else if (action === 'theme') this.theme.toggle();
  }

  protected runExport(action: string) {
    if (action === ExportAction.Docx) this.downloadCopy.emit();
    else if (action === ExportAction.Pdf) this.exportPdf.emit();
    else if (action === ExportAction.PdfA) this.exportPdfA.emit();
    else if (action === ExportAction.Signed) this.exportSigned.emit();
    else if (action === ExportAction.Json) this.exportJson.emit();
    else if (action === ExportAction.Print) this.print.emit();
    else if (action === ExportAction.Odt || action === ExportAction.Epub || action === ExportAction.Html || action === ExportAction.Text || action === ExportAction.Template || action === ExportAction.Rtf || action === ExportAction.Doc)
      this.exportAs.emit(action as string as DocumentFormat);
  }
}
