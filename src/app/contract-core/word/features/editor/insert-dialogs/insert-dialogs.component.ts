import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { InsertDialog } from '../../../core/enums/editor-action.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { AutoCorrectDialog } from './autocorrect-dialog.component';
import { ConvertTableDialog } from './convert-table-dialog.component';
import { DateTimeDialog } from './date-time-dialog.component';
import { DropCapDialog } from './drop-cap-dialog.component';
import { EquationDialog } from './equation-dialog.component';
import { FieldDialog } from './field-dialog.component';
import { FreeformDialog } from './freeform-dialog.component';
import { LanguageDialog } from './language-dialog.component';
import { NoteSettingsDialog } from './note-settings-dialog.component';
import { PasteSpecialDialog } from './paste-special-dialog.component';
import { ThemeDialog } from './theme-dialog.component';
import { AboutDialog } from './about-dialog.component';
import { QrDialog } from './qr-dialog.component';
import { StyleInspectorDialog } from './style-inspector-dialog.component';
import { StyleLoadDialog } from './style-load-dialog.component';
import { CellLookDialog } from './cell-look-dialog.component';
import { TableStyleDialog } from './table-style-dialog.component';
import { LegacyFormDialog } from './legacy-form-dialog.component';
import { RedactDialog } from './redact-dialog.component';
import { SignatureLineDialog } from './signature-line-dialog.component';
import { SortTableDialog } from './sort-table-dialog.component';
import { SpecialCharDialog } from './special-char-dialog.component';
import { TableSizeDialog } from './table-size-dialog.component';
import { TabsDialog } from './tabs-dialog.component';
import { ThesaurusDialog } from './thesaurus-dialog.component';
import { InsertGalleryDialog } from '../insert-gallery/insert-gallery-dialog.component';
import { LinkDialog } from '../insert-gallery/link-dialog.component';
import { TableGridDialog } from '../insert-gallery/table-grid-dialog.component';
import { DesignDialogs } from '../design-dialogs/design-dialogs.component';
import { MediaPickerDialog } from '../media-pickers/media-picker-dialog.component';

/** Whichever Insert menu or table conversion dialog the session has open; both editor layouts host it. */
@Component({
  selector: 'dc-wce-insert-dialogs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DesignDialogs, AutoCorrectDialog, ConvertTableDialog, DateTimeDialog, DropCapDialog, EquationDialog, FieldDialog, FreeformDialog, LanguageDialog, NoteSettingsDialog, PasteSpecialDialog, ThemeDialog, AboutDialog, QrDialog, StyleInspectorDialog, StyleLoadDialog, CellLookDialog, TableStyleDialog, LegacyFormDialog, RedactDialog, SignatureLineDialog, SortTableDialog, SpecialCharDialog, TableSizeDialog, TabsDialog, ThesaurusDialog, InsertGalleryDialog, LinkDialog, TableGridDialog, MediaPickerDialog],
  templateUrl: './insert-dialogs.component.html',
  styleUrl: './insert-dialogs.component.scss',
})
export class InsertDialogs {
  protected readonly session = inject(EditorSessionService);
  protected readonly Kind = InsertDialog;

  protected close() {
    this.session.insertDialog.set(null);
    this.session.focus();
  }
}
