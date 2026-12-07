import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../shared/ui/button/button.component';
import { IconButton } from '../../shared/ui/icon-button/icon-button.component';
import { Skeleton } from '../../shared/ui/skeleton/skeleton.component';
import { Dropdown } from '../../shared/ui/dropdown/dropdown.component';
import { ThemeService } from '../../core/services/theme/theme.service';
import { EditorEventsService } from '../../core/services/events/editor-events.service';
import { EditorSessionService } from '../../core/services/editor-session/editor-session.service';
import { FileActionsService } from '../../core/services/file-actions/file-actions.service';
import { CollaborationService } from '../../core/services/collaboration/collaboration.service';
import { EditorFeaturesService } from '../../core/services/editor-features/editor-features.service';
import { AppearanceService } from '../../core/services/appearance/appearance.service';
import { CONTRACT_EDITOR } from '../contract-editor.token';
import { PdfImportService } from '../../core/services/pdf-import/pdf-import.service';
import { ExportAction } from '../../features/editor/top-bar/enums/export-action.enum';
import { EditorCommandsService } from '../../core/services/editor-commands/editor-commands.service';
import { I18nService } from '../../core/services/i18n/i18n.service';
import { SidePanel } from '../../core/enums/side-panel.enum';
import { DropdownOption } from '../../shared/ui/dropdown/dropdown.types';
import { ocrOptions } from '../../features/editor/editor.options';
import { HelpAction } from './enums/help-action.enum';
import { MatMenuTrigger } from '@angular/material/menu';
import { SheetThemeService } from 'src/app/core/services/appearance/sheet-theme.service';
import { BookReaderService } from '../../core/services/book-reader/book-reader.service';
import { ReadAloudService } from '../../core/services/read-aloud/read-aloud.service';
import { SheetThemeMenuComponent } from 'src/app/shared/components/layout/sheet-theme-menu/sheet-theme-menu.component';

/** The contract header's actions: PDF import, text from scans, one download menu, the display, design and theme switches, help, and the people editing now. */
@Component({
  selector: 'dc-wce-contract-header-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, Button, IconButton, Skeleton, Dropdown, MatMenuTrigger, SheetThemeMenuComponent],
  templateUrl: './contract-header-actions.component.html',
  styleUrl: './contract-header-actions.component.scss',
})
export class ContractHeaderActions {
  protected readonly sheetLookOn = inject(SheetThemeService).enabled;
  protected readonly theme = inject(ThemeService);
  protected readonly events = inject(EditorEventsService);
  protected readonly session = inject(EditorSessionService);
  protected readonly files = inject(FileActionsService);
  protected readonly collab = inject(CollaborationService);
  protected readonly featureSet = inject(EditorFeaturesService);
  protected readonly appearance = inject(AppearanceService);
  protected readonly host = inject(CONTRACT_EDITOR);
  protected readonly reader = inject(ReadAloudService);
  protected readonly bookReader = inject(BookReaderService);
  protected readonly pdfImport = inject(PdfImportService);
  protected readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  protected readonly ocrMenu = ocrOptions(this.i18n.t.bind(this.i18n));
  protected readonly helpMenu = computed<DropdownOption[]>(() => [
    {
      value: HelpAction.Guide,
      label: this.i18n.t('WORD_EDITOR_GUIDE_TITLE'),
      icon: 'help',
      testId: 'contract-help-guide',
    },
    {
      value: HelpAction.Tour,
      label: this.i18n.t('WORD_EDITOR_TOUR_REPLAY'),
      icon: 'sparkles',
      testId: 'contract-help-tour',
    },
    ...(this.session.panelAllowed(SidePanel.Shortcuts)
      ? [
          {
            value: HelpAction.Shortcuts,
            label: this.i18n.t('WORD_EDITOR_SHORTCUTS_TITLE'),
            icon: 'keyboard' as const,
            testId: 'contract-help-shortcuts',
          },
        ]
      : []),
  ]);

  protected runHelp(action: string): void {
    if (action === HelpAction.Guide) this.host.guideOpen.set(true);
    else if (action === HelpAction.Tour) this.host.startTour();
    else if (action === HelpAction.Shortcuts) this.host.openTab(SidePanel.Shortcuts);
  }
  /** Filled values and the fields as JSON only exist with signature fields. */
  protected readonly exportOptions = computed(() =>
    this.featureSet.signatures()
      ? this.host.exportOptions
      : this.host.exportOptions.filter(
          o => o.value !== ExportAction.Signed && o.value !== ExportAction.Json
        )
  );
}
